/**
 * 始発・終電検索API
 * GET /api/stops/first-last
 * 
 * 指定バス停の始発・終電情報を取得
 */

interface Env {
  GTFS_DATA: KVNamespace;
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  try {
    const url = new URL(context.request.url);
    const stop = url.searchParams.get('stop');

    if (!stop) {
      return new Response(
        JSON.stringify({ error: 'stopパラメータは必須です' }),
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
    const stops = await context.env.GTFS_DATA.get(`gtfs:v${currentVersion}:stops`, 'json');

    if (!Array.isArray(stops)) {
      return new Response(
        JSON.stringify({ error: 'データ形式が不正です' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // バス停を検索
    const matchedStops = stops.filter((s: any) => s.stop_name && s.stop_name.includes(stop));

    if (matchedStops.length === 0) {
      return new Response(
        JSON.stringify({ error: 'バス停が見つかりません' }),
        { status: 404, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // 停留所ごとの始発・終バスを、時刻データを1回だけ走査して求める（全時刻をまとめて持つと、処理の上限を超える）
    const results = matchedStops.map((s: any) => ({
      stopId: s.stop_id,
      stopName: s.stop_name,
      firstBus: null as string | null,
      lastBus: null as string | null,
      totalDepartures: 0
    }));
    const byStopId = new Map(results.map((result) => [result.stopId, result]));
    for (let chunkIndex = 0; chunkIndex < 10; chunkIndex++) {
      const chunk = await context.env.GTFS_DATA.get(`gtfs:v${currentVersion}:stop_times_${chunkIndex}`, 'json');
      if (!chunk || !Array.isArray(chunk)) break;
      for (const { stop_id, departure_time } of chunk) {
        const result = byStopId.get(stop_id);
        if (!result) continue;
        if (result.firstBus === null || departure_time < result.firstBus) result.firstBus = departure_time;
        if (result.lastBus === null || departure_time > result.lastBus) result.lastBus = departure_time;
        result.totalDepartures++;
      }
    }

    return new Response(
      JSON.stringify({
        stops: results,
        count: results.length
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
