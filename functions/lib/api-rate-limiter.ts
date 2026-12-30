/**
 * /api/* のレート制限
 *
 * ユーザー管理をしていないため、IPアドレスとUser-Agentの組み合わせで利用者を区別する。
 * Pages FunctionsではRate Limitingバインディングを使えないので、次の2つを併用する。
 * - メモリ: 同じインスタンスに同時に届いたリクエストを正確に数える
 * - Cache API: 同じデータセンターの別インスタンスと回数を共有する
 * データセンターをまたいだ合計は数えないので、厳密な制限ではない。
 */

import { RateLimiter } from './mcp/rate-limiter';

const WINDOW_SECONDS = 60;
const MAX_TRACKED_CLIENTS = 1000;

export interface RateLimitPolicy {
  name: string;
  /** 1分間に許可する回数 */
  limit: number;
  memory: RateLimiter;
}

function createPolicy(name: string, limit: number): RateLimitPolicy {
  return {
    name,
    limit,
    memory: new RateLimiter({ windowMs: WINDOW_SECONDS * 1000, maxRequests: limit }),
  };
}

/** 公開REST API。全エンドポイントの合計で数える */
export const PUBLIC_POLICY = createPolicy('public', 1);

/** お知らせの英訳。英語表示の画面が、訳のないお知らせがあるときに呼ぶ */
export const ALERT_TRANSLATION_POLICY = createPolicy('alert-translations', 20);

/** お気に入りのバックアップの読み書き */
export const FAVORITES_POLICY = createPolicy('favorites', 30);

/** バックアップの新規作成。大量に作られないよう、読み書きより厳しくする */
export const FAVORITES_CREATE_POLICY = createPolicy('favorites-create', 5);

/** プッシュ通知の予約と取り消し */
export const PUSH_POLICY = createPolicy('push', 20);

/** サイト自身が使うため、または独自の制限を持つため、対象から外すパス */
const EXEMPT_PATHS = new Set([
  '/api/vehicle',
  '/api/route',
  '/api/alert',
  '/api/mcp',
  '/api/health',
]);

/** リクエストに適用する制限を返す。対象外ならnull */
export function getPolicy(request: Request): RateLimitPolicy | null {
  if (request.method === 'OPTIONS') return null;
  const path = new URL(request.url).pathname.replace(/\/+$/, '');
  if (EXEMPT_PATHS.has(path)) return null;
  if (path === '/api/favorites') return request.method === 'POST' ? FAVORITES_CREATE_POLICY : FAVORITES_POLICY;
  if (path === '/api/push') return PUSH_POLICY;
  return path === '/api/alert-translations' ? ALERT_TRANSLATION_POLICY : PUBLIC_POLICY;
}

/** 利用者の識別子。IPアドレスをそのまま残さないようハッシュ化する */
async function hashClient(request: Request): Promise<string> {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const userAgent = request.headers.get('User-Agent') ?? '';
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${ip}\n${userAgent}`)
  );
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * 利用を記録し、制限中なら再試行までの秒数を、利用できるなら0を返す。
 * 拒否したリクエストでは制限時間を延長しない。
 */
export async function consume(
  request: Request,
  cache: Cache,
  policy: RateLimitPolicy
): Promise<number> {
  const client = await hashClient(request);
  const secondsUntil = (time: number) => Math.max(1, Math.ceil((time - Date.now()) / 1000));

  if (policy.memory.getTrackedIpCount() > MAX_TRACKED_CLIENTS) policy.memory.cleanup();
  const inMemory = policy.memory.check(client);
  if (!inMemory.allowed) return secondsUntil(inMemory.resetAt);

  try {
    const key = new URL(`/__rate-limit/${policy.name}/${client}`, request.url).toString();
    const recorded = await cache.match(key);
    let { count, resetAt } = recorded
      ? ((await recorded.json()) as { count: number; resetAt: number })
      : { count: 0, resetAt: 0 };
    if (resetAt <= Date.now()) {
      count = 0;
      resetAt = Date.now() + WINDOW_SECONDS * 1000;
    }
    if (count >= policy.limit) return secondsUntil(resetAt);

    await cache.put(
      key,
      new Response(JSON.stringify({ count: count + 1, resetAt }), {
        headers: { 'Cache-Control': `max-age=${secondsUntil(resetAt)}` },
      }) as any
    );
  } catch (error) {
    // 共有の記録に失敗してもAPI自体は止めない（メモリ側の制限は効いている）
    console.error('[Rate Limit Error]', error);
  }
  return 0;
}

export function createRateLimitResponse(retryAfter: number, limit: number): Response {
  return new Response(
    JSON.stringify({
      error: `リクエストは1分間に${limit}回までです。${retryAfter}秒後に再試行してください`,
      code: 'RATE_LIMIT',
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
