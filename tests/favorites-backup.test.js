import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FavoritesStore from '../js/favorites.js';
import FavoritesBackup from '../js/favorites-backup.js';

const KEY = 'abcdefghijklmnopqrstuv';
const trip = (from, to) => ({ from, to });
const memory = () => {
  const map = new Map();
  return { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: k => map.delete(k) };
};

/** サーバーの代わり */
let server;
let online;
const respond = (status, body) => ({ ok: status < 400, status, json: async () => structuredClone(body) });
const fakeFetch = vi.fn(async (url, { method, body }) => {
  if (!online) throw new TypeError('offline');
  const data = body && JSON.parse(body);
  if (method === 'POST') {
    server = { favorites: data.favorites, version: 1 };
    return respond(201, { key: KEY, version: 1 });
  }
  if (!server) return respond(404, { code: 'BACKUP_NOT_FOUND' });
  if (method === 'GET') return respond(200, server);
  if (method === 'DELETE') {
    server = null;
    return respond(200, { deleted: true });
  }
  if (data.version !== server.version) return respond(409, { ...server, code: 'CONFLICT' });
  server = { favorites: data.favorites, version: server.version + 1 };
  return respond(200, { version: server.version });
});

/** 1台の端末。favoritesChangedは全端末共通のwindowに届くため、保存の予約は手動のsyncで代用する */
function device() {
  const storage = memory();
  const store = new FavoritesStore(storage);
  const backup = new FavoritesBackup(store, storage);
  backup.schedule = () => {};
  return { store, backup, all: () => backup.local() };
}

beforeEach(() => {
  server = null;
  online = true;
  fakeFetch.mockClear();
  vi.stubGlobal('fetch', fakeFetch);
  window.FavoritesStore = FavoritesStore;
  vi.stubGlobal('FavoritesStore', FavoritesStore);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());

describe('FavoritesBackup', () => {
  it('希望するまでは何も送らない', async () => {
    const { store, backup } = device();
    store.toggleRoute('A');
    await backup.sync(true);
    expect(fakeFetch).not.toHaveBeenCalled();
    expect(backup.link).toBeNull();
  });

  it('データを消した後や別の端末でも、リンクから戻せる', async () => {
    const old = device();
    old.store.toggleRoute('A');
    old.store.toggleTrip('佐賀駅', '県庁前');
    await old.backup.create();
    const fresh = device();
    fresh.store.toggleRoute('B');
    expect(await fresh.backup.restore(FavoritesBackup.parseKey(old.backup.link))).toBe('restored');
    // 新しい端末で先に登録していたものも残る
    expect(fresh.all()).toEqual({ routes: ['A', 'B'], trips: [trip('佐賀駅', '県庁前')] });
    expect(server.favorites).toEqual(fresh.all());
  });

  it('2台で別々に変えても、追加も削除も消し合わない', async () => {
    const phone = device();
    phone.store.toggleRoute('A');
    phone.store.toggleRoute('B');
    await phone.backup.create();
    const pc = device();
    await pc.backup.restore(KEY);
    phone.store.toggleRoute('A'); // 外す
    pc.store.toggleRoute('C');
    await pc.backup.sync();
    await phone.backup.sync();
    await pc.backup.sync(true);
    expect(server.favorites.routes).toEqual(['B', 'C']);
    expect(phone.all()).toEqual(server.favorites);
    expect(pc.all()).toEqual(server.favorites);
  });

  it('通信できない間の変更は端末に残り、後で保存する', async () => {
    const { store, backup, all } = device();
    await backup.create();
    online = false;
    store.toggleRoute('A');
    await backup.sync();
    expect(backup.failed).toBe(true);
    expect(all().routes).toEqual(['A']);
    online = true;
    await backup.sync(true);
    expect(backup.failed).toBe(false);
    expect(server.favorites.routes).toEqual(['A']);
  });

  it('保存の通信中に変更しても失わない', async () => {
    const { store, backup, all } = device();
    await backup.create();
    store.toggleRoute('A');
    const saving = backup.sync();
    await Promise.resolve();
    store.toggleRoute('B');
    await saving;
    expect(all().routes).toEqual(['A', 'B']);
    await backup.sync();
    expect(server.favorites.routes).toEqual(['A', 'B']);
  });

  it('変更がなければ通信しない', async () => {
    const { backup } = device();
    await backup.create();
    fakeFetch.mockClear();
    await backup.sync();
    expect(fakeFetch).not.toHaveBeenCalled();
  });

  it('削除すると、この端末のお気に入りは残り、他の端末は停止に気づく', async () => {
    const phone = device();
    phone.store.toggleRoute('A');
    await phone.backup.create();
    const pc = device();
    await pc.backup.restore(KEY);
    expect(await phone.backup.remove()).toBe(true);
    expect(phone.backup.link).toBeNull();
    expect(phone.all().routes).toEqual(['A']);
    await pc.backup.sync(true);
    expect(pc.backup.lost).toBe(true);
    expect(pc.all().routes).toEqual(['A']);
  });

  it('見つからないリンクでは、今の設定を変えない', async () => {
    const { store, backup } = device();
    store.toggleRoute('A');
    expect(await backup.restore(KEY)).toBe('not_found');
    expect(backup.link).toBeNull();
    expect(store.getRoutes()).toEqual(['A']);
  });

  it('リンクからキーを読み取る', () => {
    expect(FavoritesBackup.parseKey(`復元用 https://example.com/#/favorites?restore=${KEY} です`)).toBe(KEY);
    expect(FavoritesBackup.parseKey(` ${KEY}\n`)).toBe(KEY);
    expect(FavoritesBackup.parseKey(`https://example.com/#/favorites?restore=${KEY.slice(1)}`)).toBeNull();
    expect(FavoritesBackup.parseKey('こんにちは')).toBeNull();
  });
});
