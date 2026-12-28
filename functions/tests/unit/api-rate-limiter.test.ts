import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequest } from '../../api/_middleware';
import { onRequestPost } from '../../api/mcp';
import { PUBLIC_POLICY, TRANSLATE_POLICY } from '../../lib/api-rate-limiter';

/** Cache APIの代わり。有効期限は記録側のresetAtで判定されるため扱わない */
class FakeCache {
  store = new Map<string, string>();
  async match(key: string) {
    const value = this.store.get(key);
    return value === undefined ? undefined : new Response(value);
  }
  async put(key: string, response: Response) {
    this.store.set(key, await response.text());
  }
}

let cache: FakeCache;

/** 別インスタンスに届いた状態にする */
function clearMemory() {
  PUBLIC_POLICY.memory.clear();
  TRANSLATE_POLICY.memory.clear();
}

async function call(path: string, { ip = '192.0.2.1', ua = 'test-agent', method = 'GET' } = {}) {
  const request = new Request(`https://example.com${path}`, {
    method,
    headers: { 'CF-Connecting-IP': ip, 'User-Agent': ua },
  });
  return (await onRequest({ request, next: async () => new Response('ok') } as any)) as unknown as Response;
}

describe('APIのレート制限', () => {
  beforeEach(() => {
    clearMemory();
    cache = new FakeCache();
    vi.stubGlobal('caches', { default: cache });
    vi.useFakeTimers({ toFake: ['Date'], now: 1_000_000 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('同じIPとUAの2回目は、別のエンドポイントでも429になる', async () => {
    expect((await call('/api/stops/search?q=a')).status).toBe(200);
    vi.advanceTimersByTime(20_000);
    const blocked = await call('/api/routes/search?from=a&to=b');
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('Retry-After')).toBe('40');
    expect(blocked.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect((await blocked.json() as any).error).toContain('40秒後');
  });

  it('拒否されても制限時間は延びず、60秒後に再び使える', async () => {
    await call('/api/stops/search');
    vi.advanceTimersByTime(59_000);
    expect((await call('/api/stops/search')).status).toBe(429);
    vi.advanceTimersByTime(1_000);
    expect((await call('/api/stops/search')).status).toBe(200);
  });

  it('別インスタンスに届いても回数を共有する', async () => {
    await call('/api/stops/search');
    clearMemory();
    expect((await call('/api/stops/search')).status).toBe(429);
  });

  it('翻訳は1分間に20回まで。同時に送っても超えられず、公開APIとは別に数える', async () => {
    const post = () => call('/api/translate', { method: 'POST' });
    const responses = await Promise.all(Array.from({ length: 30 }, post));
    expect(responses.filter((r) => r.status === 200)).toHaveLength(20);
    const blocked = responses.find((r) => r.status === 429)!;
    expect((await blocked.json() as any).code).toBe('RATE_LIMIT');
    expect((await call('/api/stops/search')).status).toBe(200);
    vi.advanceTimersByTime(60_000);
    expect((await post()).status).toBe(200);
  });

  it('翻訳の回数も別インスタンスと共有する', async () => {
    for (let i = 0; i < 20; i++) {
      clearMemory();
      expect((await call('/api/translate', { method: 'POST' })).status).toBe(200);
    }
    clearMemory();
    expect((await call('/api/translate', { method: 'POST' })).status).toBe(429);
  });

  it('IPまたはUAが違えば別々に数える', async () => {
    await call('/api/stops/search');
    expect((await call('/api/stops/search', { ip: '192.0.2.2' })).status).toBe(200);
    expect((await call('/api/stops/search', { ua: 'other' })).status).toBe(200);
  });

  it('IPアドレスをキャッシュキーに残さない', async () => {
    await call('/api/stops/search');
    expect([...cache.store.keys()][0]).not.toContain('192.0.2.1');
  });

  it.each(['vehicle', 'route', 'alert', 'mcp', 'health'])('/api/%s は対象外', async (name) => {
    await call(`/api/${name}`);
    expect((await call(`/api/${name}`)).status).toBe(200);
    expect(cache.store.size).toBe(0);
  });

  it('CORSのプリフライトは数えない', async () => {
    await call('/api/stops/search', { method: 'OPTIONS' });
    expect((await call('/api/stops/search')).status).toBe(200);
  });

  it('記録に失敗してもAPIは使える', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('caches', { default: { match: async () => { throw new Error('cache'); } } });
    expect((await call('/api/stops/search')).status).toBe(200);
  });

  it('MCPツールはHTTPを介さずAPIを呼ぶため、続けて使える', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const data: Record<string, unknown> = {
      current_version: '1',
      'gtfs:v1:stops': [{ stop_id: 's1', stop_name: '佐賀駅', stop_lat: '33.2', stop_lon: '130.3' }],
    };
    const env = { GTFS_DATA: { get: async (key: string) => data[key] ?? null } } as any;
    for (let i = 0; i < 2; i++) {
      const response = await onRequestPost({
        env,
        request: new Request('https://example.com/api/mcp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify([
            { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } } },
            { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'search_bus_stops', arguments: { query: '佐賀駅' } } },
          ]),
        }),
      });
      const body = await response.json() as any;
      expect(body[1].result.isError).toBeFalsy();
      expect(body[1].result.content[0].text).toContain('佐賀駅');
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
