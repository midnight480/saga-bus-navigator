import { describe, it, expect, beforeEach, vi } from 'vitest';
import FavoritesStore from '../js/favorites.js';
import RouteColors from '../js/route-colors.js';

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: k => data.delete(k) };
}

beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));

describe('FavoritesStore', () => {
  it('路線と区間を登録・解除し、保存した内容を読み直せる', () => {
    const store = new FavoritesStore();
    store.toggleRoute('r1');
    store.toggleTrip('A', 'B');
    const reloaded = new FavoritesStore();
    expect(reloaded.getRoutes()).toEqual(['r1']);
    expect(reloaded.hasTrip('A', 'B')).toBe(true);
    expect(reloaded.hasTrip('B', 'A')).toBe(false);
    reloaded.toggleRoute('r1');
    expect(new FavoritesStore().hasRoute('r1')).toBe(false);
  });

  it('壊れた保存データは空として扱う', () => {
    vi.stubGlobal('localStorage', memoryStorage({ favorites: '{broken' }));
    expect(new FavoritesStore().getRoutes()).toEqual([]);
  });
});

describe('RouteColors', () => {
  const routes = Array.from({ length: 92 }, (_, i) => ({ route_id: `r${i}`, route_long_name: `線${i}`, agency_id: `a${i % 4}` }));

  it('路線ごとに異なる色を割り当てる', () => {
    const colors = new RouteColors(routes);
    expect(new Set(routes.map(r => colors.get(r.route_id))).size).toBe(routes.length);
    expect(colors.getByOperator('r0')).toBe(colors.getByOperator('r4'));
  });

  it('色を変更して元に戻せる。不正な値は無視する', () => {
    const colors = new RouteColors(routes);
    const original = colors.get('r0');
    colors.set('r0', 'red;}');
    expect(colors.get('r0')).toBe(original);
    colors.set('r0', '#123456');
    expect(new RouteColors(routes).get('r0')).toBe('#123456');
    colors.set('r0', null);
    expect(colors.get('r0')).toBe(original);
  });
});
