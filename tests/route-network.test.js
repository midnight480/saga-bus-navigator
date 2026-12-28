import { describe, it, expect } from 'vitest';
import RouteNetwork from '../js/route-network.js';

describe('RouteNetwork', () => {
  const base = {
    routes: [{ route_id: 'r', route_long_name: '線', agency_id: 'a' }],
    agencies: [{ agency_id: 'a', agency_name: '社' }],
    stops: [
      { stop_id: '1', stop_name: 'A', stop_lat: '33.20', stop_lon: '130.20' },
      { stop_id: '2', stop_name: 'B', stop_lat: '33.30', stop_lon: '130.30' }
    ],
    stopTimes: [
      { trip_id: 't', stop_id: '2', stop_sequence: '2' },
      { trip_id: 't', stop_id: '1', stop_sequence: '1' }
    ]
  };

  it('形状を並べ替えて路線にまとめる', () => {
    const [route] = RouteNetwork.build({
      ...base,
      trips: [{ trip_id: 't', route_id: 'r', shape_id: 's' }],
      shapes: [
        { shape_id: 's', shape_pt_lat: '33.30', shape_pt_lon: '130.30', shape_pt_sequence: '10' },
        { shape_id: 's', shape_pt_lat: '33.20', shape_pt_lon: '130.20', shape_pt_sequence: '2' }
      ]
    });
    expect(route.operator).toBe('社');
    expect(route.lines[0]).toEqual([[33.2, 130.2], [33.3, 130.3]]);
    expect(route.stopIds).toEqual(['1', '2']);
  });

  it('形状がない便は停留所を結んだ線にする', () => {
    const [route] = RouteNetwork.build({ ...base, trips: [{ trip_id: 't', route_id: 'r', shape_id: '' }], shapes: [] });
    expect(route.lines[0]).toEqual([[33.2, 130.2], [33.3, 130.3]]);
  });

  it('線分までの距離を求める', () => {
    expect(RouteNetwork.distanceToSegment([5, 3], [0, 0], [10, 0])).toBe(3);
    expect(RouteNetwork.distanceToSegment([13, 4], [0, 0], [10, 0])).toBe(5);
  });
});
