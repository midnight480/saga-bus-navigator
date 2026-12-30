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
const { delayMinutes, findVehicle, latestArrival } = await import('../push-worker/src/trip-feed');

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
  route: '路線', from: 'ゆめタウン佐賀', to: '佐賀駅', url: '/#/live?trip=a'
};

describe('予約の内容の確認', () => {
  it('正しい内容だけを受け付ける', () => {
    expect(parseReminder({ ...reminder, extra: 1 }, NOW)).toEqual(reminder);
    expect(parseReminder({ ...reminder, to: '' }, NOW)).not.toBeNull();
    [null, {}, { ...reminder, url: 'https://example.com/' }, { ...reminder, lang: 'fr' }, { ...reminder, from: 'a'.repeat(201) },
      { ...reminder, stops: [] }, { ...reminder, stops: [[1, 2, 3], [1, 2, 3]] }, { ...reminder, departAt: NOW + 48 * 3600000 }
    ].forEach(value => expect(parseReminder(value, NOW)).toBeNull());
  });

  it('出発まで10分を切っていれば断る', () => {
    expect(parseReminder(reminder, at('15:29:59'))).not.toBeNull();
    expect(parseReminder(reminder, at('15:30:00'))).toBeNull();
  });
});

describe('PushReminder', () => {
  let data, alarm, object, pushed, status, subscription;

  beforeEach(async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    data = new Map();
    alarm = null;
    pushed = 0;
    status = 201;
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
      if (String(url).endsWith('.pb')) return new Response(null, { status: 503 });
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
});
