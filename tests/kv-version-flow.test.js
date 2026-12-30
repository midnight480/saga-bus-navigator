// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { uploadToKV } = require('../scripts/upload_to_kv.js');
const { rollback } = require('../scripts/rollback.js');

describe('KVのデータの更新と、元に戻す操作', () => {
  let store;
  let dir;
  let failList;

  beforeEach(() => {
    failList = false;
    store = new Map([['current_version', '20260101000000'], ['gtfs:v20260101000000:stops', '[]']]);
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kv-'));
    fs.writeFileSync(path.join(dir, 'stops.json'), '[{"stop_id":"a"}]');
    ['log', 'error', 'warn'].forEach(name => vi.spyOn(console, name).mockImplementation(() => {}));
    vi.stubGlobal('fetch', async (url, { method = 'GET', body } = {}) => {
      const { pathname, searchParams } = new URL(url);
      if (pathname.endsWith('/keys')) {
        if (failList) {
          failList = false;
          return new Response('error', { status: 500 });
        }
        const result = [...store.keys()].filter(key => key.startsWith(searchParams.get('prefix'))).map(name => ({ name }));
        return Response.json({ result });
      }
      const key = decodeURIComponent(pathname.split('/values/')[1]);
      if (method === 'PUT') store.set(key, body);
      else if (method === 'DELETE') store.delete(key);
      else return new Response(store.get(key) ?? null, { status: store.has(key) ? 200 : 404 });
      return Response.json({ success: true });
    });
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true });
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // functions/api/ は、current_versionの値をそのままキーに使ってデータを読む
  const readLikeApi = () => store.get(`gtfs:v${store.get('current_version')}:stops`);

  it('更新するとAPIが新しいデータを読み、戻すと元のデータを読む', async () => {
    await uploadToKV(dir, 'account-id', 'token', 'namespace-id');
    expect(readLikeApi()).toBe('[{"stop_id":"a"}]');
    await rollback('account-id', 'token', 'namespace-id');
    expect(readLikeApi()).toBe('[]');
  });

  it('古い版の片付けに失敗しても、使い始めた新しいデータは消さない', async () => {
    failList = true;
    await uploadToKV(dir, 'account-id', 'token', 'namespace-id');
    expect(readLikeApi()).toBe('[{"stop_id":"a"}]');
  });
});
