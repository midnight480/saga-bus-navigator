import { describe, it, expect } from 'vitest';
import StopGroups from '../js/stop-groups.js';
import '../js/app.js';

const stops = [
  { stop_id: 'p', stop_name: '佐賀駅バスセンター', location_type: '1', parent_station: '' },
  { stop_id: 'a', stop_name: '佐賀駅バスセンター 2番のりば', location_type: '0', parent_station: 'p' },
  { stop_id: 'b', stop_name: '佐賀駅バスセンター 3番のりば', location_type: '0', parent_station: 'p' },
  { stop_id: 'c', stop_name: '市役所前', location_type: '0', parent_station: '' }
];
const row = (tripId, stopSequence, stopName, minute) => ({
  tripId, stopSequence, stopName, hour: 8, minute, weekdayType: '平日', routeNumber: 'r', routeName: '線', operator: '社'
});

describe('停留所のまとめ', () => {
  const groups = new StopGroups(stops);

  it('のりばを停留所名にまとめる', () => {
    expect(groups.toGroup('佐賀駅バスセンター 2番のりば')).toBe('佐賀駅バスセンター');
    expect(groups.expand('佐賀駅バスセンター').has('佐賀駅バスセンター 3番のりば')).toBe(true);
    expect(groups.search('佐賀駅')).toEqual(['佐賀駅バスセンター']);
  });

  it('停留所名で全のりばの便を検索し、実際ののりばを返す', () => {
    const search = new window.SearchController([
      row('t1', 1, '佐賀駅バスセンター 2番のりば', 0), row('t1', 2, '市役所前', 5),
      row('t2', 1, '佐賀駅バスセンター 3番のりば', 10), row('t2', 2, '市役所前', 15)
    ], []);
    search.setStopGroups(groups);
    const results = search.searchDirectTrips('佐賀駅バスセンター', '市役所前', { type: 'departure-time', hour: 8, minute: 0 }, '平日');
    expect(results.map(r => r.departureStop).sort()).toEqual([
      '佐賀駅バスセンター 2番のりば', '佐賀駅バスセンター 3番のりば'
    ]);
  });

  it('循環線で降車停留所が乗車停留所の前にもある場合も検索できる', () => {
    const search = new window.SearchController(
      [row('t', 1, 'B', 0), row('t', 2, 'A', 5), row('t', 3, 'B', 10)], []);
    const [result] = search.searchDirectTrips('A', 'B', { type: 'first-bus' }, '平日');
    expect(result.departureTime).toBe('08:05');
    expect(result.arrivalTime).toBe('08:10');
  });

  it('運行日が分かる場合は、その日に走らない便を除く', () => {
    const search = new window.SearchController(
      [row('普段', 1, 'A', 0), row('普段', 2, 'B', 5), row('お盆', 1, 'A', 0), row('お盆', 2, 'B', 5)],
      [], null, [], [{ trip_id: '普段', service_id: '平日' }, { trip_id: 'お盆', service_id: '盆' }]);
    const results = search.searchDirectTrips('A', 'B', { type: 'first-bus' }, '平日', new Set(['平日']));
    expect(results.map(r => r.tripId)).toEqual(['普段']);
  });
});
