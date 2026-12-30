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

    // 始発・終バスは、データを更新するときに計算してある（scripts/build-api-tables.js）
    const routes = await context.env.GTFS_DATA.get(`gtfs:v${currentVersion}:api_routes`, 'json');

    if (!Array.isArray(routes)) {
      return new Response(
        JSON.stringify({ error: 'データ形式が不正です' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const route = routes.find((r: any) => r.route_id === routeId);

    if (!route || route.total_trips === 0) {
      return new Response(
        JSON.stringify({
          error: route ? '指定された路線に時刻データが見つかりません' : '指定された路線が見つかりません',
          route_id: routeId
        }),
        { status: 404, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response(JSON.stringify(route), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
    });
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
