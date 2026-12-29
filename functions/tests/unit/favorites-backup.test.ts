import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequest } from '../../api/favorites';
import { FAVORITES_CREATE_POLICY, FAVORITES_POLICY, getPolicy } from '../../lib/api-rate-limiter';

/** 本物のSQLiteを、D1と同じ呼び方で使えるようにする */
function createDb() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../../../migrations/0001_favorites_backup.sql', import.meta.url), 'utf8'));
  const prepare = (sql: string) => {
    let values: any[] = [];
    const statement = {
      bind: (...args: any[]) => { values = args; return statement; },
      first: async () => sqlite.prepare(sql).get(...values) ?? null,
      run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }),
    };
    return statement;
  };
  return { sqlite, prepare, batch: async (list: any[]) => { for (const item of list) await item.run(); } };
}

const favorites = { routes: ['1西与賀線'], trips: [{ from: '佐賀駅バスセンター', to: '県庁前' }] };
let db: ReturnType<typeof createDb>;

async function call(method: string, { key, body }: { key?: string; body?: unknown } = {}) {
  const request = new Request('https://example.com/api/favorites', {
    method,
    headers: key ? { Authorization: `Bearer ${key}` } : {},
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const response = (await onRequest({ request, env: { FAVORITES_DB: db } } as any)) as unknown as Response;
  return { status: response.status, headers: response.headers, body: (await response.json()) as any };
}

describe('お気に入りのバックアップAPI', () => {
  beforeEach(() => { db = createDb(); });
  afterEach(() => vi.useRealTimers());

  it('作成・読み込み・更新・削除ができる', async () => {
    const created = await call('POST', { body: { favorites } });
    expect(created.status).toBe(201);
    const { key } = created.body;
    expect(key).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect((await call('GET', { key })).body).toEqual({ favorites, version: 1 });

    const changed = { routes: [], trips: [] };
    expect((await call('PUT', { key, body: { favorites: changed, version: 1 } })).body).toEqual({ version: 2 });
    expect((await call('GET', { key })).body).toEqual({ favorites: changed, version: 2 });

    expect((await call('DELETE', { key })).status).toBe(200);
    expect((await call('GET', { key })).body.code).toBe('BACKUP_NOT_FOUND');
    expect((await call('PUT', { key, body: { favorites, version: 2 } })).status).toBe(404);
  });

  it('復元キーをそのまま保存せず、他のサイトから読める設定にしない', async () => {
    const { headers, body } = await call('POST', { body: { favorites } });
    expect(JSON.stringify(db.sqlite.prepare('SELECT * FROM favorites_backup').all())).not.toContain(body.key);
    expect(headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(headers.get('Cache-Control')).toBe('no-store');
  });

  it('別の端末が先に変えていたら、上書きせずに今の内容を返す', async () => {
    const { key } = (await call('POST', { body: { favorites } })).body;
    const first = { routes: ['A'], trips: [] };
    await call('PUT', { key, body: { favorites: first, version: 1 } });
    const conflict = await call('PUT', { key, body: { favorites: { routes: ['B'], trips: [] }, version: 1 } });
    expect(conflict.status).toBe(409);
    expect(conflict.body).toMatchObject({ favorites: first, version: 2 });
  });

  it.each([
    ['JSONでない', '{'],
    ['項目がない', { favorites: { routes: [] } }],
    ['文字列でない', { favorites: { routes: [1], trips: [] } }],
    ['区間が不完全', { favorites: { routes: [], trips: [{ from: 'A' }] } }],
    ['件数が多すぎる', { favorites: { routes: Array(101).fill('A'), trips: [] } }],
    ['名前が長すぎる', { favorites: { routes: ['A'.repeat(101)], trips: [] } }],
    ['全体が大きすぎる', { favorites, extra: 'A'.repeat(33000) }],
  ])('%s内容は保存しない', async (_, body) => {
    expect((await call('POST', { body })).status).toBe(400);
    expect(db.sqlite.prepare('SELECT count(*) AS n FROM favorites_backup').get()).toEqual({ n: 0 });
  });

  it('余分な項目は保存しない', async () => {
    const { key } = (await call('POST', {
      body: { favorites: { ...favorites, memo: 'x', trips: [{ ...favorites.trips[0], name: 'x' }] } },
    })).body;
    expect((await call('GET', { key })).body.favorites).toEqual(favorites);
  });

  it('キーがない・形が違う・対応しないメソッドは断る', async () => {
    expect((await call('GET')).status).toBe(404);
    expect((await call('GET', { key: "' OR 1=1 --" })).status).toBe(404);
    expect((await call('PATCH')).status).toBe(405);
  });

  it('長く使われていないものは、次の作成時に削除する。読むだけでも使ったとみなす', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-01T00:00:00Z') });
    const unused = (await call('POST', { body: { favorites } })).body.key;
    const used = (await call('POST', { body: { favorites } })).body.key;
    vi.setSystemTime(new Date('2027-12-01T00:00:00Z'));
    await call('GET', { key: used });
    vi.setSystemTime(new Date('2028-03-01T00:00:00Z'));
    await call('POST', { body: { favorites } });
    expect((await call('GET', { key: unused })).status).toBe(404);
    expect((await call('GET', { key: used })).status).toBe(200);
  });

  it('公開APIとは別の回数制限を使い、作成はより厳しくする', () => {
    const policy = (method: string) => getPolicy(new Request('https://example.com/api/favorites', { method }));
    expect(policy('GET')).toBe(FAVORITES_POLICY);
    expect(policy('POST')).toBe(FAVORITES_CREATE_POLICY);
    expect(FAVORITES_CREATE_POLICY.limit).toBeLessThan(FAVORITES_POLICY.limit);
  });
});
