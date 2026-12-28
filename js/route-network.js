/**
 * RouteNetwork - 路線図（全路線の形状）データの生成と読み込み
 *
 * shapes.txtは約12万点あるため、路線ごとにまとめて間引いた軽量データを使う。
 * 生成処理(build)はビルド時の前処理(Node)と、前処理済みデータがない場合の
 * ブラウザ側フォールバックの両方から利用する。
 */
const RouteNetwork = {
  /** 前処理済みファイルのパス */
  PROCESSED_PATH: 'data/processed/route_network.json',

  /** 間引きの許容誤差（メートル） */
  TOLERANCE_M: 8,

  /**
   * Douglas-Peucker法で折れ線を間引く
   * @param {Array<[number, number]>} points - [緯度, 経度]の配列
   * @param {number} toleranceM - 許容誤差（メートル）
   */
  simplify(points, toleranceM = RouteNetwork.TOLERANCE_M) {
    if (points.length <= 2) return points.slice();
    const latScale = 111320;
    const lngScale = latScale * Math.cos((points[0][0] * Math.PI) / 180);
    const xy = points.map(p => [p[1] * lngScale, p[0] * latScale]);
    const keep = new Uint8Array(points.length);
    keep[0] = keep[points.length - 1] = 1;
    const stack = [[0, points.length - 1]];

    while (stack.length > 0) {
      const [start, end] = stack.pop();
      let maxDist = 0;
      let index = -1;
      for (let i = start + 1; i < end; i++) {
        const d = RouteNetwork.distanceToSegment(xy[i], xy[start], xy[end]);
        if (d > maxDist) {
          maxDist = d;
          index = i;
        }
      }
      if (maxDist > toleranceM) {
        keep[index] = 1;
        stack.push([start, index], [index, end]);
      }
    }
    return points.filter((_, i) => keep[i]);
  },

  /** 点pと線分abの距離（平面座標） */
  distanceToSegment(p, a, b) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const lengthSq = dx * dx + dy * dy;
    const t = lengthSq === 0 ? 0
      : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSq));
    return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
  },

  /**
   * GTFSの各テーブルから路線図データを生成する
   * @returns {Array<{id, name, operator, gtfsColor, tripCount, lines, stopIds, otherStopIds}>}
   *   lines: [緯度, 経度]の折れ線の配列 / stopIds: 代表便の停車順 / otherStopIds: それ以外の停留所
   */
  build({ routes, trips, stopTimes, stops, shapes = [], agencies = [] }) {
    const round = value => Math.round(parseFloat(value) * 1e5) / 1e5;
    const operatorById = new Map(agencies.map(a => [a.agency_id, a.agency_name]));
    const stopById = new Map(stops.map(s => [s.stop_id, s]));

    const shapePoints = new Map();
    shapes.forEach(row => {
      if (!shapePoints.has(row.shape_id)) shapePoints.set(row.shape_id, []);
      shapePoints.get(row.shape_id).push(row);
    });

    const stopsByTrip = new Map();
    stopTimes.forEach(row => {
      if (!stopsByTrip.has(row.trip_id)) stopsByTrip.set(row.trip_id, []);
      stopsByTrip.get(row.trip_id).push(row);
    });

    const tripsByRoute = new Map();
    trips.forEach(trip => {
      if (!tripsByRoute.has(trip.route_id)) tripsByRoute.set(trip.route_id, []);
      tripsByRoute.get(trip.route_id).push(trip);
    });

    return routes.map(route => {
      const routeTrips = tripsByRoute.get(route.route_id) || [];
      const lines = new Map(); // 重複する形状は1本にまとめる
      const patterns = new Map(); // 停車パターン -> 便数
      const addLine = points => {
        if (points.length >= 2) lines.set(JSON.stringify(points), points);
      };
      const usedShapes = new Set();

      routeTrips.forEach(trip => {
        const stopIds = (stopsByTrip.get(trip.trip_id) || [])
          .slice()
          .sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence))
          .map(row => row.stop_id);
        const key = stopIds.join('|');
        const pattern = patterns.get(key) || { stopIds, count: 0 };
        pattern.count++;
        patterns.set(key, pattern);

        if (trip.shape_id && shapePoints.has(trip.shape_id)) {
          if (usedShapes.has(trip.shape_id)) return;
          usedShapes.add(trip.shape_id);
          const points = shapePoints.get(trip.shape_id)
            .slice()
            .sort((a, b) => Number(a.shape_pt_sequence) - Number(b.shape_pt_sequence))
            .map(row => [round(row.shape_pt_lat), round(row.shape_pt_lon)]);
          addLine(RouteNetwork.simplify(points));
        } else if (pattern.count === 1) {
          // 形状データがない便は停留所を直線で結ぶ
          addLine(stopIds
            .map(id => stopById.get(id))
            .filter(Boolean)
            .map(s => [round(s.stop_lat), round(s.stop_lon)]));
        }
      });

      // 便数が最も多い停車パターンを代表とする
      const main = Array.from(patterns.values())
        .sort((a, b) => b.count - a.count || b.stopIds.length - a.stopIds.length)[0];
      const stopIds = main ? main.stopIds : [];
      const seen = new Set(stopIds);
      const otherStopIds = [];
      patterns.forEach(pattern => pattern.stopIds.forEach(id => {
        if (!seen.has(id)) {
          seen.add(id);
          otherStopIds.push(id);
        }
      }));

      return {
        id: route.route_id,
        name: route.route_long_name || route.route_short_name || route.route_id,
        operator: operatorById.get(route.agency_id) || '',
        gtfsColor: route.route_color || '',
        tripCount: routeTrips.length,
        lines: Array.from(lines.values()),
        stopIds,
        otherStopIds
      };
    }).filter(route => route.lines.length > 0);
  },

  /**
   * 路線図データを読み込む（1回だけ読み込んで使い回す）
   * 前処理済みJSONがない、または現在の路線と一致しない場合はZIPから生成する。
   */
  load(dataLoader) {
    if (!RouteNetwork._promise) {
      RouteNetwork._promise = RouteNetwork._load(dataLoader).catch(error => {
        RouteNetwork._promise = null; // 次回の表示時に再試行できるようにする
        throw error;
      });
    }
    return RouteNetwork._promise;
  },

  async _load(dataLoader) {
    try {
      const response = await fetch(RouteNetwork.PROCESSED_PATH);
      if (response.ok) {
        const network = await response.json();
        const known = new Set(dataLoader.routes.map(r => r.route_id));
        if (Array.isArray(network) && network.length > 0 && network.every(r => known.has(r.id))) {
          return network;
        }
      }
    } catch (error) {
      console.warn('[RouteNetwork] 前処理済みの路線図データを利用できません。ZIPから生成します:', error);
    }

    const zip = await dataLoader.loadGTFSZip(await dataLoader.findGTFSZipFile());
    const [shapesText, agencyText] = await Promise.all([
      dataLoader.extractGTFSFile(zip, 'shapes.txt').catch(() => null),
      dataLoader.extractGTFSFile(zip, 'agency.txt')
    ]);
    return RouteNetwork.build({
      routes: dataLoader.routes,
      trips: dataLoader.trips,
      stopTimes: dataLoader.stopTimes,
      stops: dataLoader.gtfsStops,
      shapes: shapesText ? GTFSParser.parse(shapesText) : [],
      agencies: GTFSParser.parse(agencyText)
    });
  }
};

if (typeof window !== 'undefined') window.RouteNetwork = RouteNetwork;
if (typeof module !== 'undefined' && module.exports) module.exports = RouteNetwork;
