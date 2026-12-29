import { describe, it, expect, afterEach, vi } from 'vitest';
import StopListView from '../js/stop-list-view.js';

const row = (trip_id, stop_id, stop_sequence, departure_time) => ({ trip_id, stop_id, stop_sequence, departure_time });

describe('StopListView.patterns', () => {
  it('行き先と停留所の並びが同じ便をまとめ、便数の多い順に並べる', () => {
    const trip = (trip_id, trip_headsign) => ({ trip_id, trip_headsign, service_id: '平日' });
    const patterns = StopListView.patterns(
      [trip('x', '東'), trip('a', '西'), trip('b', '西')],
      [
        row('a', '2', '10', '08:10:00'), row('a', '1', '9', '08:00:00'),
        row('b', '1', '1', '24:05:00'), row('b', '2', '2', '24:15:00'),
        row('x', '2', '1', '09:00:00'), row('x', '1', '2', '09:10:00'),
        row('他の路線', '1', '1', '07:00:00')
      ]);
    expect(patterns.map(({ headsign, stopIds }) => [headsign, stopIds])).toEqual([['西', ['1', '2']], ['東', ['2', '1']]]);
    expect(patterns[0].trips.map(({ id, minutes }) => [id, minutes])).toEqual([['a', [480, 490]], ['b', [1445, 1455]]]);
  });
});

describe('StopListView.nextArrivals', () => {
  const trips = [{ id: 'a', minutes: [480, 490, 500] }, { id: 'b', minutes: [510, 520, 530] }];

  it('位置がわからない便は、予定時刻を過ぎたら次の便にする', () => {
    expect(StopListView.nextArrivals(trips, 3, 495, new Map())).toEqual([
      { scheduled: 510, wait: 15 }, { scheduled: 520, wait: 25 }, { scheduled: 500, wait: 5 }
    ]);
  });

  it('遅れているバスは、通過していない停留所にまだ来る', () => {
    const running = new Map([['a', { passed: 0, delay: 10 }]]);
    expect(StopListView.nextArrivals(trips, 3, 495, running)).toEqual([
      { scheduled: 510, wait: 15 }, { scheduled: 490, wait: 5 }, { scheduled: 500, wait: 15 }
    ]);
  });

  it('予定時刻を過ぎても、位置がわかっていればまもなく到着とする', () => {
    const running = new Map([['a', { passed: 0, delay: 0 }]]);
    expect(StopListView.nextArrivals(trips, 3, 495, running)[1]).toEqual({ scheduled: 490, wait: 0 });
  });

  it('遅れがわからないまま予定時刻を過ぎたら、待ち時間を出さない', () => {
    const running = new Map([['a', { passed: 0, delay: null }]]);
    expect(StopListView.nextArrivals(trips, 3, 495, running).slice(1))
      .toEqual([{ scheduled: 490, wait: null }, { scheduled: 500, wait: 5 }]);
  });

  it('今日の便が残っていなければnullにする', () => {
    expect(StopListView.nextArrivals(trips, 3, 600, new Map())).toEqual([null, null, null]);
  });
});

describe('StopListView.candidateTrips', () => {
  it('運行日のデータでは走らない便でも、走行中なら次のバスに含める', () => {
    const [weekday, holiday, other] = [{ id: '平日' }, { id: '土日祝' }, { id: '平日2' }];
    const pattern = { trips: [weekday, holiday, other] };
    expect(StopListView.candidateTrips(pattern, [holiday], new Map([['平日', { passed: 0, delay: 0 }]])))
      .toEqual([weekday, holiday]);
  });
});

describe('StopListView.nowMinutes', () => {
  it('深夜0時台は前日の24時台として数える', () => {
    expect(StopListView.nowMinutes(new Date(2027, 0, 13, 0, 10))).toBe(1450);
    expect(StopListView.nowMinutes(new Date(2027, 0, 13, 10, 0))).toBe(600);
  });
});

describe('placeOf', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('走行中・始発前・終点到着後・位置不明を言い分ける', () => {
    vi.stubGlobal('ViewUtils', { t: (key, params) => (params ? `${key}:${params.name}` : key) });
    vi.stubGlobal('window', { liveView: { isStopped: () => false } });
    const place = passed => StopListView.prototype.placeOf.call({ nameOf: id => id }, {}, { stopIds: ['A', 'B', 'C'] }, passed);
    expect([-1, 0, 2, null].map(place)).toEqual(['stops.heading:A', 'stops.heading:B', 'stops.stopped:C', 'stops.position_unknown']);
  });
});
