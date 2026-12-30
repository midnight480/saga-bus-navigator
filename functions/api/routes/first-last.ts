/**
 * 路線の始発・終バス検索API
 * GET /api/routes/first-last
 * 
 * 指定路線の始発・終バス情報を取得
 */

interface Env {
  GTFS_DATA: KVNamespace;
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  try {
    const url = new URL(context.request.url);
    const routeId = url.searchParams.get('route_id');

    if (!routeId) {
      return new Response(
        JSON.stringify({ error: 'route_idパラメータは必須です' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // KVから現在のバージョンを取得
    const currentVersion = await context.env.GTFS_DATA.get('current_version');
    if (!currentVersion) {
      return new Response(
        JSON.stringify({ error: 'GTFSデータが利用できません' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // データを取得
    const routes = await context.env.GTFS_DATA.get(`gtfs:v${currentVersion}:routes`, 'json');
    const trips = await context.env.GTFS_DATA.get(`gtfs:v${currentVersion}:trips`, 'json');

    if (!Array.isArray(routes) || !Array.isArray(trips)) {
      return new Response(
        JSON.stringify({ error: 'データ形式が不正です' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // 路線を検索
    const route = routes.find((r: any) => r.route_id === routeId);

    if (!route) {
      return new Response(
        JSON.stringify({ 
          error: '指定された路線が見つかりません',
          route_id: routeId 
        }),
        { status: 404, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // 該当路線のトリップを取得
    const routeTrips = trips.filter((t: any) => t.route_id === routeId);

    if (routeTrips.length === 0) {
      return new Response(
        JSON.stringify({ 
          error: '指定された路線にトリップが見つかりません',
          route_id: routeId 
        }),
        { status: 404, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // 便ごとに、最初と最後に停車する時刻を記録する。
    // 便のたびに全時刻を探したり、全時刻をまとめて持ったりすると、処理の上限を超える
    const ends = new Map<string, { first?: any; last?: any }>(routeTrips.map((t: any) => [t.trip_id, {}]));
    for (let chunkIndex = 0; chunkIndex < 10; chunkIndex++) {
      const chunk = await context.env.GTFS_DATA.get(`gtfs:v${currentVersion}:stop_times_${chunkIndex}`, 'json');
      if (!chunk || !Array.isArray(chunk)) break;
      for (const stopTime of chunk) {
        const end = ends.get(stopTime.trip_id);
        if (!end) continue;
        const sequence = parseInt(stopTime.stop_sequence);
        if (!end.first || sequence < parseInt(end.first.stop_sequence)) end.first = stopTime;
        if (!end.last || sequence > parseInt(end.last.stop_sequence)) end.last = stopTime;
      }
    }

    const tripTimes = routeTrips.flatMap((trip: any) => {
      const { first, last } = ends.get(trip.trip_id)!;
      return first ? [{
        trip_id: trip.trip_id,
        trip_headsign: trip.trip_headsign || '',
        departure_time: first.departure_time,
        arrival_time: last.arrival_time,
        departure_stop_id: first.stop_id,
        arrival_stop_id: last.stop_id,
      }] : [];
    });

    if (tripTimes.length === 0) {
      return new Response(
        JSON.stringify({ 
          error: '指定された路線に時刻データが見つかりません',
          route_id: routeId 
        }),
        { status: 404, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // 始発と終バスを特定（出発時刻でソート）
    tripTimes.sort((a, b) => a.departure_time.localeCompare(b.departure_time));
    const firstBus = tripTimes[0];
    const lastBus = tripTimes[tripTimes.length - 1];

    return new Response(
      JSON.stringify({
        route_id: routeId,
        route_name: route.route_long_name || route.route_short_name || '',
        first_bus: {
          trip_id: firstBus.trip_id,
          trip_headsign: firstBus.trip_headsign,
          departure_time: firstBus.departure_time,
          arrival_time: firstBus.arrival_time,
          departure_stop_id: firstBus.departure_stop_id,
          arrival_stop_id: firstBus.arrival_stop_id,
        },
        last_bus: {
          trip_id: lastBus.trip_id,
          trip_headsign: lastBus.trip_headsign,
          departure_time: lastBus.departure_time,
          arrival_time: lastBus.arrival_time,
          departure_stop_id: lastBus.departure_stop_id,
          arrival_stop_id: lastBus.arrival_stop_id,
        },
        total_trips: tripTimes.length,
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
        },
      }
    );
  } catch (error) {
    console.error('[API Error]', error);
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};

// CORS対応
export const onRequestOptions: PagesFunction<Env> = async () => {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
};
