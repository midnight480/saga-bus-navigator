/**
 * APIとMCPが読む、検索用の小さな表を作る
 *
 * Cloudflareの無料プランでは、1回の処理に使えるCPU時間が10ミリ秒しかない。
 * 数十MBのstop_timesをAPIで読むと必ず超えるため、必要な計算をここで済ませておく。
 *
 * - api_stops:  [stop_id, stop_name, 始発, 終バス, 本数] の配列
 * - api_routes: 路線ごとの始発・終バス（/api/routes/first-last の応答そのもの）
 * - api_trips:  { headsigns, patterns, trips }
 *     patterns: 停車する停留所（api_stopsの番号）の並び。同じ並びの便で共有する
 *     trips:    [trip_id, 路線の番号, headsignsの番号, patternsの番号, 時刻]
 *     時刻:     停車順に「,」でつないだ文字列。0時からの分で、到着と出発が違えば「到着/出発」
 */

function toMinutes(time) {
  const match = /^(\d+):(\d{2}):00$/.exec(time);
  if (!match) throw new Error(`時刻を分の単位で表せません: ${time}`);
  return Number(match[1]) * 60 + Number(match[2]);
}

function createIndexer() {
  const indexes = new Map();
  return {
    values: [],
    add(value, key = value) {
      if (!indexes.has(key)) {
        indexes.set(key, this.values.length);
        this.values.push(value);
      }
      return indexes.get(key);
    }
  };
}

function buildApiTables({ stops, routes, trips, stop_times: stopTimes }) {
  const apiStops = stops.map(stop => [stop.stop_id, stop.stop_name, null, null, 0]);
  const stopIndexes = new Map(stops.map((stop, index) => [stop.stop_id, index]));
  const timesByTrip = new Map(trips.map(trip => [trip.trip_id, []]));

  for (const stopTime of stopTimes) {
    const times = timesByTrip.get(stopTime.trip_id);
    const stop = apiStops[stopIndexes.get(stopTime.stop_id)];
    if (!times || !stop) {
      throw new Error(`便か停留所が見つかりません: ${stopTime.trip_id} ${stopTime.stop_id}`);
    }
    times.push(stopTime);
    if (stop[2] === null || stopTime.departure_time < stop[2]) stop[2] = stopTime.departure_time;
    if (stop[3] === null || stopTime.departure_time > stop[3]) stop[3] = stopTime.departure_time;
    stop[4]++;
  }

  const apiRoutes = routes.map(route => ({
    route_id: route.route_id,
    route_name: route.route_long_name || route.route_short_name || '',
    first_bus: null,
    last_bus: null,
    total_trips: 0
  }));
  const routeIndexes = new Map(routes.map((route, index) => [route.route_id, index]));
  const headsigns = createIndexer();
  const patterns = createIndexer();
  const apiTrips = [];

  for (const trip of trips) {
    const times = timesByTrip.get(trip.trip_id).sort((a, b) => a.stop_sequence - b.stop_sequence);
    const routeIndex = routeIndexes.get(trip.route_id);
    if (routeIndex === undefined) throw new Error(`路線が見つかりません: ${trip.route_id}`);
    if (times.length === 0) continue;

    const [first, last] = [times[0], times[times.length - 1]];
    const bus = {
      trip_id: trip.trip_id,
      trip_headsign: trip.trip_headsign || '',
      departure_time: first.departure_time,
      arrival_time: last.arrival_time,
      departure_stop_id: first.stop_id,
      arrival_stop_id: last.stop_id
    };
    const route = apiRoutes[routeIndex];
    if (!route.first_bus || bus.departure_time < route.first_bus.departure_time) route.first_bus = bus;
    if (!route.last_bus || bus.departure_time >= route.last_bus.departure_time) route.last_bus = bus;
    route.total_trips++;

    const pattern = times.map(time => stopIndexes.get(time.stop_id));
    apiTrips.push([
      trip.trip_id,
      routeIndex,
      headsigns.add(bus.trip_headsign),
      patterns.add(pattern, pattern.join()),
      times.map(time => {
        const [arrival, departure] = [toMinutes(time.arrival_time), toMinutes(time.departure_time)];
        return arrival === departure ? arrival : `${arrival}/${departure}`;
      }).join()
    ]);
  }

  return {
    api_stops: apiStops,
    api_routes: apiRoutes,
    api_trips: { headsigns: headsigns.values, patterns: patterns.values, trips: apiTrips }
  };
}

module.exports = { buildApiTables };
