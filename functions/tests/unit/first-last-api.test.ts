import { describe, expect, it } from 'vitest';
import { onRequestGet as routeFirstLast } from '../../api/routes/first-last';
import { onRequestGet as stopFirstLast } from '../../api/stops/first-last';
import { buildApiTables } from '../../../scripts/build-api-tables';

const time = (trip_id: string, stop_id: string, stop_sequence: string, clock: string) =>
  ({ trip_id, stop_id, stop_sequence, arrival_time: clock, departure_time: clock });

const apiTables = buildApiTables({
  stops: [['A', '佐賀駅1番'], ['Z', '佐賀駅2番'], ['B', '県庁前'], ['C', '市役所']].map(([stop_id, stop_name]) => ({ stop_id, stop_name })),
  routes: [{ route_id: 'R', route_long_name: '古湯線' }, { route_id: 'X' }, { route_id: 'none' }],
  trips: [...['late', 'early', 'empty'].map(trip_id => ({ trip_id, route_id: 'R', trip_headsign: trip_id })), { trip_id: 'other', route_id: 'X' }],
  // 停車順はそろっていない。停車順は文字でなく数で比べる
  stop_times: [
    time('late', 'B', '10', '21:30:00'), time('late', 'C', '9', '21:20:00'), time('early', 'A', '1', '06:00:00'), time('other', 'A', '1', '05:00:00'),
    time('late', 'A', '2', '21:00:00'), time('early', 'B', '2', '06:30:00'),
  ],
});
const tables: Record<string, unknown> = {
  current_version: '1',
  ...Object.fromEntries(Object.entries(apiTables).map(([name, data]) => [`gtfs:v1:${name}`, data])),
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

  it('路線がない場合と、時刻がない場合は404を返す', async () => {
    expect(await call(routeFirstLast, 'route_id=unknown')).toMatchObject({ status: 404, body: { route_id: 'unknown' } });
    expect(await call(routeFirstLast, 'route_id=none')).toMatchObject({ status: 404, body: { route_id: 'none' } });
  });

  it('分の単位で表せない時刻や、存在しない便があれば、表を作らずに止める', () => {
    const data = { stops: [{ stop_id: 'A' }], routes: [{ route_id: 'R' }], trips: [{ trip_id: 't', route_id: 'R' }] };
    expect(() => buildApiTables({ ...data, stop_times: [time('t', 'A', '1', '08:00:30')] })).toThrow('08:00:30');
    expect(() => buildApiTables({ ...data, stop_times: [time('missing', 'A', '1', '08:00:00')] })).toThrow('missing');
  });
});
