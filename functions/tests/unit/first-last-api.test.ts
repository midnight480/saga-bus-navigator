import { describe, expect, it } from 'vitest';
import { onRequestGet as routeFirstLast } from '../../api/routes/first-last';
import { onRequestGet as stopFirstLast } from '../../api/stops/first-last';

const time = (trip_id: string, stop_id: string, stop_sequence: string, clock: string) =>
  ({ trip_id, stop_id, stop_sequence, arrival_time: clock, departure_time: clock });

const tables: Record<string, unknown> = {
  current_version: '1',
  'gtfs:v1:stops': [{ stop_id: 'A', stop_name: '佐賀駅1番' }, { stop_id: 'Z', stop_name: '佐賀駅2番' }, { stop_id: 'B', stop_name: '県庁前' }],
  'gtfs:v1:routes': [{ route_id: 'R', route_long_name: '古湯線' }],
  'gtfs:v1:trips': [...['late', 'early', 'empty'].map(trip_id => ({ trip_id, route_id: 'R', trip_headsign: trip_id })), { trip_id: 'other', route_id: 'X' }],
  // 停車順はそろっておらず、1つの便がチャンクをまたぐ。停車順は文字でなく数で比べる
  'gtfs:v1:stop_times_0': [time('late', 'B', '10', '21:30:00'), time('late', 'C', '9', '21:20:00'), time('early', 'A', '1', '06:00:00'), time('other', 'A', '1', '05:00:00')],
  'gtfs:v1:stop_times_1': [time('late', 'A', '2', '21:00:00'), time('early', 'B', '2', '06:30:00')],
};

const call = async (handler: any, query: string) => {
  const request = new Request(`https://example.com/?${query}`);
  const response = await handler({ request, env: { GTFS_DATA: { get: async (key: string) => tables[key] ?? null } } });
  return { status: response.status, body: await response.json() };
};

describe('始発・終バスのAPI', () => {
  it('路線の始発と終バスを、時刻のある便だけから返す', async () => {
    const { body } = await call(routeFirstLast, 'route_id=R');
    expect(body.first_bus).toEqual({ trip_id: 'early', trip_headsign: 'early', departure_time: '06:00:00', arrival_time: '06:30:00', departure_stop_id: 'A', arrival_stop_id: 'B' });
    expect(body.last_bus).toEqual({ trip_id: 'late', trip_headsign: 'late', departure_time: '21:00:00', arrival_time: '21:30:00', departure_stop_id: 'A', arrival_stop_id: 'B' });
    expect(body.total_trips).toBe(2);
  });

  it('停留所ごとの始発と終バスを返し、便がなければnullにする', async () => {
    const { body } = await call(stopFirstLast, 'stop=佐賀駅');
    expect(body.stops).toEqual([
      { stopId: 'A', stopName: '佐賀駅1番', firstBus: '05:00:00', lastBus: '21:00:00', totalDepartures: 3 },
      { stopId: 'Z', stopName: '佐賀駅2番', firstBus: null, lastBus: null, totalDepartures: 0 },
    ]);
  });
});
