/**
 * 経路検索API（簡易版）
 * GET /api/routes/search
 * 
 * 始点と終点を指定して経路を検索し、時刻表情報を返す
 */

interface Env {
  GTFS_DATA: KVNamespace;
}

/** 0時からの分を、GTFSと同じ形の時刻にする */
const formatTime = (minutes: string) => {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(Math.floor(Number(minutes) / 60))}:${pad(Number(minutes) % 60)}:00`;
};

export const onRequestGet: PagesFunction<Env> = async (context) => {
  try {
    const url = new URL(context.request.url);
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    const type = url.searchParams.get('type') || 'now';
    const limitParam = url.searchParams.get('limit');

    // パラメータバリデーション
    if (!from || !to) {
      return new Response(
        JSON.stringify({ error: 'fromとtoパラメータは必須です' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const limit = limitParam ? parseInt(limitParam, 10) : 5;

    // KVから現在のバージョンを取得
    const currentVersion = await context.env.GTFS_DATA.get('current_version');
    if (!currentVersion) {
      return new Response(
        JSON.stringify({ error: 'GTFSデータが利用できません' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // 検索用の小さな表を読む（形はscripts/build-api-tables.jsを参照）
    const [stops, routes, timetable] = await Promise.all([
      context.env.GTFS_DATA.get(`gtfs:v${currentVersion}:api_stops`, 'json'),
      context.env.GTFS_DATA.get(`gtfs:v${currentVersion}:api_routes`, 'json'),
      context.env.GTFS_DATA.get(`gtfs:v${currentVersion}:api_trips`, 'json'),
    ]);

    if (!Array.isArray(stops) || !Array.isArray(routes) || !Array.isArray(timetable?.trips)) {
      return new Response(
        JSON.stringify({ error: 'データ形式が不正です' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // バス停を検索（以降は停留所を番号で扱う）
    const findStops = (query: string) => new Set<number>(
      stops.flatMap(([, name]: any, index: number) => (name && name.includes(query) ? [index] : []))
    );
    const fromStops = findStops(from);
    const toStops = findStops(to);

    if (fromStops.size === 0 || toStops.size === 0) {
      return new Response(
        JSON.stringify({ 
          routes: [],
          count: 0,
          message: 'バス停が見つかりません'
        }),
        { status: 200, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } }
      );
    }

    // 経路を検索
    const foundRoutes: any[] = [];

    // 停車する並びごとに、始点と終点が何番目かを求める。始点→終点の順に停車しない並びはnull
    const legs = timetable.patterns.map((pattern: number[]) => {
      const fromIndex = pattern.findIndex((stop) => fromStops.has(stop));
      const toIndex = pattern.findIndex((stop) => toStops.has(stop));
      return fromIndex >= 0 && fromIndex < toIndex ? { pattern, fromIndex, toIndex } : null;
    });

    for (const [tripId, routeIndex, headsignIndex, patternIndex, times] of timetable.trips) {
      const leg = legs[patternIndex];
      if (!leg) continue;

      const stopTimes = times.split(',');
      foundRoutes.push({
        tripId,
        routeName: routes[routeIndex].route_name || '不明',
        headsign: timetable.headsigns[headsignIndex],
        departureTime: formatTime(stopTimes[leg.fromIndex].split('/').pop()),
        arrivalTime: formatTime(stopTimes[leg.toIndex].split('/')[0]),
        fromStop: stops[leg.pattern[leg.fromIndex]][1],
        toStop: stops[leg.pattern[leg.toIndex]][1],
      });

      if (foundRoutes.length >= limit) break;
    }

    return new Response(
      JSON.stringify({
        routes: foundRoutes,
        count: foundRoutes.length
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
