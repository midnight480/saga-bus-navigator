import { describe, expect, it, vi } from 'vitest';
import { onRequestGet } from '../../api/routes/search';
import { buildApiTables } from '../../../scripts/build-api-tables';

const stop = (stop_id: string, stop_name: string) => ({ stop_id, stop_name });
const time = (trip_id: string, stop_id: string, stop_sequence: string, clock: string) =>
  ({ trip_id, stop_id, stop_sequence, arrival_time: clock, departure_time: clock });

const apiTables = buildApiTables({
  stops: [stop('A1', '佐賀駅1番'), stop('A2', '佐賀駅2番'), stop('B', '県庁前'), stop('C', '古湯温泉')],
  routes: [{ route_id: 'R', route_long_name: '古湯線' }],
  trips: ['out', 'back', 'loop', 'late'].map(trip_id => ({ trip_id, route_id: 'R', trip_headsign: trip_id })),
  // 停車順はそろっていない。停車順は文字でなく数で比べる
  stop_times: [
    time('out', 'C', '10', '09:00:00'), time('out', 'B', '9', '08:30:00'),
    time('back', 'C', '1', '10:00:00'), time('back', 'A1', '2', '11:00:00'),
    time('loop', 'A2', '3', '12:30:00'), time('loop', 'C', '2', '12:20:00'),
    { ...time('out', 'A1', '2', '08:00:00'), arrival_time: '07:58:00' }, time('loop', 'A1', '1', '12:00:00'),
    time('late', 'A2', '1', '23:50:00'), { ...time('late', 'C', '2', '24:15:00'), departure_time: '24:16:00' },
  ],
});
const tables: Record<string, unknown> = {
  current_version: '1',
  ...Object.fromEntries(Object.entries(apiTables).map(([name, data]) => [`gtfs:v1:${name}`, data])),
};

async function search(query: Record<string, string>) {
  const get = vi.fn(async (key: string) => tables[key] ?? null);
  const request = new Request(`https://example.com/api/routes/search?${new URLSearchParams(query)}`);
  const response = await onRequestGet({ request, env: { GTFS_DATA: { get } } } as any);
  return { status: response.status, body: await response.json() as any };
}

describe('GET /api/routes/search', () => {
  it('始点→終点の順に停車する便だけを、便の並び順で返す', async () => {
    const { status, body } = await search({ from: '佐賀駅', to: '古湯温泉' });
    expect(status).toBe(200);
    expect(body.routes.map((r: any) => [r.tripId, r.departureTime, r.arrivalTime, r.fromStop])).toEqual([
      ['out', '08:00:00', '09:00:00', '佐賀駅1番'],
      ['loop', '12:00:00', '12:20:00', '佐賀駅1番'],
      ['late', '23:50:00', '24:15:00', '佐賀駅2番'],
    ]);
    expect(body.routes[0].routeName).toBe('古湯線');
  });

  it('limitの件数で打ち切る', async () => {
    const { body } = await search({ from: '佐賀駅', to: '古湯温泉', limit: '2' });
    expect(body.count).toBe(2);
  });

  it('停留所がなければ空の結果を返す', async () => {
    const { status, body } = await search({ from: '存在しない', to: '古湯温泉' });
    expect(status).toBe(200);
    expect(body).toMatchObject({ routes: [], count: 0 });
  });
});
