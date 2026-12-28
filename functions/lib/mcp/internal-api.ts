import { onRequestGet as searchStops } from '../../api/stops/search';
import { onRequestGet as searchRoutes } from '../../api/routes/search';
import { onRequestGet as getFirstLast } from '../../api/routes/first-last';

/** MCPツールがREST APIを呼び出す関数 */
export type FetchApi = (url: string) => Promise<Response>;

const HANDLERS: Record<string, PagesFunction<any>> = {
  '/api/stops/search': searchStops,
  '/api/routes/search': searchRoutes,
  '/api/routes/first-last': getFirstLast,
};

/**
 * REST APIの処理をHTTPを介さずに呼び出す関数を作る。
 * 公開APIのレート制限を受けないようにするため（MCP側には独自の制限がある）。
 */
export function createInternalFetch(env: unknown): FetchApi {
  return async (url) => {
    const handler = HANDLERS[new URL(url).pathname];
    if (!handler) return new Response(JSON.stringify({ error: 'Not Found' }), { status: 404 });
    return (await handler({ request: new Request(url), env } as any)) as any;
  };
}
