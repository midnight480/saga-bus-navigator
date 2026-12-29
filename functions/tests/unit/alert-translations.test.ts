import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequestGet } from '../../api/alert-translations';
import { readAlertTexts } from '../../lib/alert-feed';
import { parseTranslation } from '../../lib/alert-translation';

/** 2026-12-29に配信されていた本物のalert.pb（3件） */
const FEED = new Uint8Array(readFileSync(new URL('../fixtures/alert.pb', import.meta.url)));
const reply = (title: string, body: string) => ({ choices: [{ message: { content: '```json\n' + JSON.stringify({ title, body }) + '\n```' } }] });

describe('alert.pbの読み取り', () => {
  it('見出しと本文を、改行も含めて取り出す', () => {
    const alerts = readAlertTexts(FEED);
    expect(alerts.map(({ header }) => header)).toEqual([
      '【重要・佐賀市営バス】時刻情報のご利用に関するご注意',
      '佐賀空港発のバスをご利用のお客様へ',
      '年末年始期間中のバスの運行について【2026年12月30日～2027年1月3日】',
    ]);
    expect(alerts[1].description).toContain('確認できていない状態です。\r\n航空機に接続する');
  });

  it('途中で切れたデータはエラーにする', () => {
    expect(() => readAlertTexts(FEED.subarray(0, 500))).toThrow();
    expect(readAlertTexts(new Uint8Array())).toEqual([]);
  });
});

describe('訳の確認', () => {
  const source = { header: '最終便の変更', description: '２１：３５発を9:05発にします。https://example.com/a をご覧ください。' };
  const check = (title: string, body: string) => parseTranslation(JSON.stringify({ title, body }), source);

  it('時刻とURLが原文と同じなら採用する', () => {
    expect(check('Last bus', 'The 21:35 bus now leaves at 09:05. See https://example.com/a.')).toEqual({
      header: 'Last bus',
      description: 'The 21:35 bus now leaves at 09:05. See https://example.com/a.',
    });
  });

  it.each([
    ['時刻が違う', 'Last bus', 'The 21:35 bus now leaves at 9:50. See https://example.com/a'],
    ['時刻が抜けた', 'Last bus', 'The last bus changes. See https://example.com/a'],
    ['URLが違う', 'Last bus', 'The 21:35 bus now leaves at 9:05. See https://example.com/b'],
    ['日本語が残っている', '最終便の変更', 'The 21:35 bus now leaves at 9:05. See https://example.com/a'],
    ['本文がない', 'Last bus', ''],
  ])('%sなら採用しない', (_name, title, body) => {
    expect(check(title, body)).toBeNull();
  });

  it('JSONでない返事は採用しない', () => {
    expect(parseTranslation('Sorry, I cannot help.', source)).toBeNull();
    expect(parseTranslation(undefined, source)).toBeNull();
  });

  it('HTMLの中のURLも比べる', () => {
    const html = { header: '', description: '<a href="https://example.com/a">こちら</a>' };
    expect(parseTranslation(JSON.stringify({ title: '', body: '<a href="https://example.com/a">here</a>' }), html)).not.toBeNull();
    expect(parseTranslation(JSON.stringify({ title: '', body: '<a href="https://evil.example/">here</a>' }), html)).toBeNull();
  });
});

describe('GET /api/alert-translations', () => {
  let store: Map<string, { value: string; ttl: number }>;
  let edge: Map<string, Response>;
  let run: ReturnType<typeof vi.fn>;

  async function call() {
    const pending: Promise<unknown>[] = [];
    const response = (await onRequestGet({
      request: new Request('https://example.com/api/alert-translations?x=1'),
      env: {
        AI: { run },
        GTFS_DATA: {
          get: async (key: string) => (store.has(key) ? JSON.parse(store.get(key)!.value) : null),
          put: async (key: string, value: string, options: any) => { store.set(key, { value, ttl: options.expirationTtl }); },
        },
      },
      waitUntil: (promise: Promise<unknown>) => pending.push(promise),
    } as any)) as unknown as Response;
    await Promise.all(pending);
    return { status: response.status, body: (await response.json()) as any };
  }

  beforeEach(() => {
    store = new Map();
    edge = new Map();
    run = vi.fn(async (_model: string, { messages }: any) => reply(`EN ${JSON.parse(messages[1].content).title.length}`, 'Body'));
    vi.stubGlobal('caches', { default: {
      match: async (key: string) => edge.get(key)?.clone(),
      put: async (key: string, response: Response) => { edge.set(key, response); },
    } });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(FEED)));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('配信中のお知らせを訳し、原文と組にして返す', async () => {
    const { status, body } = await call();
    expect(status).toBe(200);
    expect(body.translations).toHaveLength(3);
    expect(body.translations[1]).toMatchObject({
      source: { header: '佐賀空港発のバスをご利用のお客様へ' },
      translation: { header: 'EN 17', description: 'Body' },
    });
  });

  it('同じお知らせは一度しか訳さない', async () => {
    await call();
    await call();
    expect(fetch).toHaveBeenCalledTimes(1); // エッジキャッシュ
    edge.clear();
    expect((await call()).body.translations).toHaveLength(3);
    expect(run).toHaveBeenCalledTimes(3);
  });

  it('おかしな訳は返さず、しばらく訳し直さない', async () => {
    run.mockResolvedValue(reply('運休', '日本語のまま'));
    expect((await call()).body.translations).toEqual([]);
    edge.clear();
    await call();
    expect(run).toHaveBeenCalledTimes(3);
    expect([...store.values()].every(({ ttl }) => ttl === 21600)).toBe(true);
  });

  it('1件の翻訳に失敗しても、ほかは返す。失敗は保存せず次に訳し直す', async () => {
    run.mockRejectedValueOnce(new Error('quota'));
    expect((await call()).body.translations).toHaveLength(2);
    edge.clear();
    expect((await call()).body.translations).toHaveLength(3);
  });

  it('配信元に接続できなければ502を返し、キャッシュしない', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })));
    expect((await call()).status).toBe(502);
    expect(edge.size).toBe(0);
  });
});
