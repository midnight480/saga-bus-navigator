/**
 * 公開REST APIのレート制限
 *
 * ユーザー管理をしていないため、IPアドレスとUser-Agentの組み合わせで利用者を区別する。
 * Pages FunctionsではRate Limitingバインディングを使えないので、Cache APIに記録する。
 * 記録はデータセンターごとで、同時に届いたリクエストは両方通ることがある（厳密な制限ではない）。
 */

export const PUBLIC_API_WINDOW_SECONDS = 60;

/** サイト自身が使うため、または独自の制限を持つため、対象から外すパス */
const EXEMPT_PATHS = new Set([
  '/api/vehicle',
  '/api/route',
  '/api/alert',
  '/api/translate',
  '/api/mcp',
  '/api/health',
]);

export function isRateLimited(request: Request): boolean {
  if (request.method === 'OPTIONS') return false;
  const path = new URL(request.url).pathname.replace(/\/+$/, '');
  return !EXEMPT_PATHS.has(path);
}

/** 利用者ごとのキャッシュキー。IPアドレスをそのまま残さないようハッシュ化する */
async function createCacheKey(request: Request): Promise<Request> {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const userAgent = request.headers.get('User-Agent') ?? '';
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${ip}\n${userAgent}`)
  );
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return new Request(new URL(`/__rate-limit/${hash}`, request.url).toString());
}

/**
 * 利用を記録し、制限中なら再試行までの秒数を、利用できるなら0を返す。
 * 拒否したリクエストでは制限時間を延長しない。
 */
export async function consume(request: Request, cache: Cache, now = Date.now()): Promise<number> {
  const key = await createCacheKey(request);
  const recorded = await cache.match(key as any);
  if (recorded) {
    const retryAfter = Math.ceil((Number(await recorded.text()) - now) / 1000);
    if (retryAfter > 0) return retryAfter;
  }

  const resetAt = now + PUBLIC_API_WINDOW_SECONDS * 1000;
  await cache.put(
    key as any,
    new Response(String(resetAt), {
      headers: { 'Cache-Control': `max-age=${PUBLIC_API_WINDOW_SECONDS}` },
    }) as any
  );
  return 0;
}

export function createRateLimitResponse(retryAfter: number): Response {
  return new Response(
    JSON.stringify({
      error: `リクエストは1分間に1回までです。${retryAfter}秒後に再試行してください`,
    }),
    {
      status: 429,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'Retry-After': String(retryAfter),
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Retry-After',
      },
    }
  );
}
