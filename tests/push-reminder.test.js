// @vitest-environment node
import fs from 'fs';
import path from 'path';
import protobuf from 'protobufjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class { constructor(ctx, env) { Object.assign(this, { ctx, env }); } },
  WorkerEntrypoint: class {}
}));
const { PushReminder } = await import('../push-worker/src/index');
const { parseReminder } = await import('../push-worker/src/reminder');
const { approach, delayMinutes, findVehicle, latestArrival } = await import('../push-worker/src/trip-feed');

const FeedMessage = protobuf.parse(fs.readFileSync(path.join(__dirname, '../js/gtfs-realtime.proto'), 'utf8')).root
  .lookupType('transit_realtime.FeedMessage');
const feed = entity => FeedMessage.encode(FeedMessage.fromObject({ header: { gtfsRealtimeVersion: '2.0' }, entity })).finish();

const TRIP = '1_平日_15時40分_系統51112';
const at = time => Date.parse(`2026-12-08T${time}+09:00`);
const dayStart = at('00:00:00');
// 緯度0.01度（約1.1km）ごとに5分
const stops = [0, 1, 2, 3].map(i => [i + 1, 15 * 60 + 40 + i * 5, 33.2 + i * 0.01, 130.3]);
const routeFeed = (...arrivals) => feed([
  { id: 'other', tripUpdate: { trip: { tripId: 'other' }, stopTimeUpdate: [{ stopSequence: 1, arrival: { time: at('15:59:00') / 1000 } }] } },
  { id: 't', tripUpdate: { trip: { tripId: TRIP }, stopTimeUpdate: arrivals.map(([stopSequence, time]) => ({ stopSequence, arrival: { time: at(time) / 1000 } })) } }
]);
const vehicleFeed = (latitude, time) => feed([
  { id: 'v', vehicle: { trip: { tripId: TRIP }, position: { latitude, longitude: 130.3 }, currentStopSequence: 2, timestamp: at(time) / 1000 } }
]);

describe('便の遅れ', () => {
  it('到着の記録と車両の位置を読み、最後に着いた停留所から遅れを求める', () => {
    const now = at('15:52:00');
    const arrival = latestArrival(routeFeed([1, '15:41:00'], [2, '15:49:30'], [3, '15:55:00']), TRIP, now);
    expect(arrival).toEqual({ sequence: 2, time: at('15:49:30') / 1000 });
    const vehicle = findVehicle(vehicleFeed(33.212, '15:51:30'), TRIP);
    expect(vehicle.latitude).toBeCloseTo(33.212, 4);
    expect(vehicle.timestamp).toBe(at('15:51:30') / 1000);
    expect(delayMinutes(stops, dayStart, arrival, vehicle, now)).toBe(4);
    expect(delayMinutes(stops, dayStart, arrival, null, now)).toBe(4);
  });

  it('記録がない便、前の日の記録、現在地と合わない記録では、遅れを出さない', () => {
    const now = at('15:52:00');
    expect(latestArrival(routeFeed(), TRIP, now)).toBeNull();
    expect(latestArrival(feed([]), TRIP, now)).toBeNull();
    expect(findVehicle(feed([]), TRIP)).toBeNull();
    expect(delayMinutes(stops, dayStart, null, null, now)).toBeNull();
    expect(delayMinutes(stops, dayStart, { sequence: 2, time: at('15:45:00') / 1000 - 86400 }, null, now)).toBeNull();
    // 1つ目に着いた直後なのに、時刻表で40分先の場所にいる
    const far = stops.map(([sequence, , latitude, longitude], i) => [sequence, 940 + i * 20, latitude, longitude]);
    expect(delayMinutes(far, dayStart, { sequence: 1, time: at('15:51:00') / 1000 },
      { latitude: 33.23, longitude: 130.3, timestamp: at('15:52:00') / 1000 }, now)).toBeNull();
  });
});

const NOW = at('15:00:00');
const reminder = {
  id: 'board:a', tripId: TRIP, departAt: at('15:40:00'), dayStart, stops, lang: 'ja',
  route: '路線', from: 'ゆめタウン佐賀', to: '佐賀駅', url: '/#/live?trip=a', alightIndex: null, before: ''
};
// 4つ目の停留所（15:55）で降りる。1つ前は15:50
const alight = { ...reminder, id: 'alight:a', alightIndex: 3, before: '県庁前' };

describe('停留所に着くまでの見込み', () => {
  const near = (arrival, vehicle, time, known = null) => approach(stops, 2, dayStart, arrival, vehicle, known, at(time));
  const arrived = (sequence, time) => ({ sequence, time: at(time) / 1000 });
  const bus = (latitude, time, longitude = 130.3) => ({ latitude, longitude, timestamp: at(time) / 1000 });

  it('現在地から求め、位置の情報が古い分も差し引く', () => {
    // 2つ目と3つ目のちょうど中間。残りは2分半で、30秒前の位置
    const result = near(arrived(2, '15:50:00'), bus(33.215, '15:52:00'), '15:52:30');
    expect(result).toMatchObject({ estimated: false, passed: false, delay: 5 });
    expect(result.minutes).toBeCloseTo(2, 1);
    // 渋滞で止まっていれば、時刻表の時刻を過ぎても、着くとはみなさない
    expect(near(arrived(2, '15:50:00'), bus(33.215, '16:09:50'), '16:10:00').minutes).toBeGreaterThan(2);
  });

  it('着いた記録があれば着いたとし、その次にも着いていれば通り過ぎたとする', () => {
    expect(near(arrived(3, '15:51:00'), null, '15:51:10')).toMatchObject({ minutes: 0, estimated: false, passed: false });
    expect(near(arrived(4, '15:56:00'), null, '15:56:10')).toMatchObject({ passed: true });
  });

  it('位置が分からない、古い、路線から離れている場合は、時刻表と遅れから推定する', () => {
    [null, bus(33.215, '15:45:00'), bus(33.215, '15:52:30', 130.4)].forEach(vehicle =>
      expect(near(arrived(2, '15:48:00'), vehicle, '15:52:30')).toEqual({ minutes: 0.5, estimated: true, passed: false, delay: 3 }));
    expect(near(null, null, '15:52:30', 4)).toEqual({ minutes: 1.5, estimated: true, passed: false, delay: 4 });
    expect(near(null, null, '15:48:00')).toEqual({ minutes: 2, estimated: true, passed: false, delay: null });
  });

  it('同じ道を戻る便では、着いた停留所より先の区間にいるとみなす', () => {
    const round = [[1, 940, 33.2, 130.3], [2, 950, 33.22, 130.3], [3, 960, 33.2, 130.3], [4, 965, 33.19, 130.3]];
    const back = approach(round, 2, dayStart, arrived(2, '15:50:00'), bus(33.21, '15:55:00'), null, at('15:55:00'));
    expect(back.minutes).toBeCloseTo(5, 1);
  });
});

describe('予約の内容の確認', () => {
  it('正しい内容だけを受け付ける', () => {
    expect(parseReminder({ ...reminder, extra: 1 }, NOW)).toEqual(reminder);
    expect(parseReminder({ ...reminder, to: '' }, NOW)).not.toBeNull();
    [null, {}, { ...reminder, url: 'https://example.com/' }, { ...reminder, lang: 'fr' }, { ...reminder, from: 'a'.repeat(201) },
      { ...reminder, stops: [] }, { ...reminder, stops: [[1, 2, 3], [1, 2, 3]] }, { ...reminder, departAt: NOW + 48 * 3600000 }
    ].forEach(value => expect(parseReminder(value, NOW)).toBeNull());
  });

  it('降車の通知は、降りる停留所と1つ前の名前が必要で、出発した後でも受け付ける', () => {
    expect(parseReminder(alight, at('15:52:00'))).toEqual(alight);
    expect(parseReminder(alight, at('17:55:00'))).toBeNull();
    [{ alightIndex: 0 }, { alightIndex: 4 }, { alightIndex: 1.5 }, { alightIndex: '3' }, { before: '' }, { to: '' }]
      .forEach(change => expect(parseReminder({ ...alight, ...change }, NOW)).toBeNull());
  });

  it('出発まで10分を切っていれば断る', () => {
    expect(parseReminder(reminder, at('15:29:59'))).not.toBeNull();
    expect(parseReminder(reminder, at('15:30:00'))).toBeNull();
  });
});

describe('PushReminder', () => {
  let data, alarm, object, pushed, status, subscription, live;

  beforeEach(async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    data = new Map();
    alarm = null;
    pushed = 0;
    status = 201;
    live = null;
    const storage = {
      kv: {
        get: key => data.get(key), put: (key, value) => data.set(key, value), delete: key => data.delete(key),
        list: ({ prefix }) => [...data].filter(([key]) => key.startsWith(prefix))
      },
      setAlarm: async time => { alarm = time; },
      deleteAll: async () => { data.clear(); alarm = null; }
    };
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
    subscription = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
      keys: { p256dh: Buffer.from(raw).toString('base64url'), auth: Buffer.alloc(16).toString('base64url') }
    };
    object = new PushReminder({ storage }, {
      VAPID_PRIVATE_JWK: JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey)), VAPID_SUBJECT: 'https://example.com'
    });
    vi.stubGlobal('fetch', vi.fn(async url => {
      if (String(url).endsWith('.pb')) {
        const body = live && live()[String(url).endsWith('route.pb') ? 0 : 1];
        return new Response(body, { status: body ? 200 : 503 });
      }
      pushed++;
      return new Response(null, { status });
    }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  const fire = async () => { vi.setSystemTime(alarm); await object.alarm(); };

  it('乗車10分前に1回だけ送り、送り終えたら購読の情報を消す（運行情報を取得できなくても送る）', async () => {
    await object.schedule(subscription, reminder);
    await object.schedule(subscription, reminder);
    expect(alarm).toBe(at('15:30:00'));
    await fire();
    expect(pushed).toBe(1);
    expect(data.size).toBe(0);
    await object.alarm();
    expect(pushed).toBe(1);
  });

  it('降車の通知ができる前に保存された予約も、乗車の通知として送る', async () => {
    const { alightIndex, before, ...old } = reminder;
    await object.schedule(subscription, old);
    expect(alarm).toBe(at('15:30:00'));
    await fire();
    expect([pushed, data.size]).toEqual([1, 0]);
  });

  it('複数の予約を順に送り、取り消した予約は送らない', async () => {
    await object.schedule(subscription, { ...reminder, id: 'b', departAt: at('16:40:00') });
    await object.schedule(subscription, reminder);
    await object.schedule(subscription, { ...reminder, id: 'c', departAt: at('15:50:00') });
    await object.cancel('c');
    await fire();
    expect([pushed, alarm]).toEqual([1, at('16:30:00')]);
    await object.cancel('b');
    expect([data.size, alarm]).toEqual([0, null]);
  });

  it('一時的な失敗は送り直し、出発の時刻を過ぎたらやめる', async () => {
    await object.schedule(subscription, reminder);
    status = 503;
    await fire();
    expect(alarm).toBe(at('15:30:15'));
    status = 201;
    await fire();
    expect([pushed, data.size]).toEqual([2, 0]);

    vi.setSystemTime(NOW);
    await object.schedule(subscription, reminder);
    vi.setSystemTime(at('15:40:00'));
    await object.alarm();
    expect([pushed, data.size]).toEqual([2, 0]);
  });

  it('端末で通知が取り消されていたら、すべての予約を消す', async () => {
    await object.schedule(subscription, reminder);
    await object.schedule(subscription, { ...reminder, id: 'b', departAt: at('16:40:00') });
    status = 410;
    await fire();
    expect([pushed, data.size, alarm]).toEqual([1, 0, null]);
  });

  /** 予約がなくなるまで進め、送った時刻を返す */
  const run = async () => {
    const sent = [];
    let checks = 0;
    while (alarm !== null) {
      if (++checks > 100) throw new Error('終わらない');
      const before = pushed;
      vi.setSystemTime(Math.max(alarm, Date.now()));
      await object.alarm();
      if (pushed > before) sent.push(Date.now());
    }
    return { sent, checks };
  };
  const clock = time => new Date(time + 9 * 3600000).toISOString().slice(11, 19);

  it('降車の通知は、遅れて走るバスが1つ前の停留所に着く直前に、1回だけ送る', async () => {
    // 8分遅れで一定の速さ。配信は30秒古い
    live = () => {
      const time = Date.now() - 30000;
      const minutes = (time - at('15:48:00')) / 60000;
      const arrivals = stops.filter((_, i) => i * 5 <= minutes).map((_, i) => [i + 1, clock(at('15:48:00') + i * 300000)]);
      return [routeFeed(...arrivals), vehicleFeed(33.2 + Math.max(0, minutes) * 0.002, clock(time))];
    };
    await object.schedule(subscription, alight);
    expect(alarm).toBe(at('15:40:00'));
    const { sent, checks } = await run();
    expect(sent).toHaveLength(1);
    // 1つ前に着くのは15:58
    expect(sent[0]).toBeGreaterThanOrEqual(at('15:57:00'));
    expect(sent[0]).toBeLessThanOrEqual(at('15:58:00'));
    expect(checks).toBeLessThan(25);
    expect(data.size).toBe(0);
  });

  it('運行情報がなければ、時刻表の時刻に合わせて送る', async () => {
    await object.schedule(subscription, alight);
    const { sent } = await run();
    expect(sent).toHaveLength(1);
    expect(Math.abs(sent[0] - at('15:49:30'))).toBeLessThanOrEqual(15000);
  });

  it('途中で運行情報が途切れたら、最後に分かった遅れを使う', async () => {
    live = () => (Date.now() < at('15:47:00') ? [routeFeed([1, '15:46:00']), feed([])] : [null, null]);
    await object.schedule(subscription, alight);
    const { sent } = await run();
    expect(sent).toHaveLength(1);
    expect(Math.abs(sent[0] - at('15:55:30'))).toBeLessThanOrEqual(15000);
  });

  it('乗車と降車の両方を予約すると、それぞれ1回ずつ送る', async () => {
    await object.schedule(subscription, alight);
    await object.schedule(subscription, reminder);
    const { sent } = await run();
    expect(sent.map(time => time < at('15:40:00'))).toEqual([true, false]);
    expect(data.size).toBe(0);
  });

  it('降車の通知は、降りる停留所に着いた後や、取り消した後には送らない', async () => {
    live = () => [routeFeed([4, '15:49:00']), feed([])];
    await object.schedule(subscription, alight);
    vi.setSystemTime(at('15:49:30'));
    await object.alarm();
    expect([pushed, data.size]).toEqual([0, 0]);

    live = () => { data.delete('reminder:alight:a'); return [null, null]; };
    await object.schedule(subscription, alight);
    vi.setSystemTime(at('15:50:00'));
    await object.alarm();
    expect([pushed, data.size]).toEqual([0, 0]);
  });

  it('降車の通知の送信に失敗したら、降りる停留所に着くころまで送り直す', async () => {
    status = 503;
    await object.schedule(subscription, alight);
    vi.setSystemTime(at('15:50:00'));
    await object.alarm();
    expect(alarm).toBe(at('15:50:15'));
    const { sent } = await run();
    expect(sent.at(-1)).toBeLessThan(at('15:55:00'));
    expect(data.size).toBe(0);
  });
});
