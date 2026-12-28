import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import OsmTiles from '../js/osm-tiles.js';

describe('OsmTiles', () => {
  let handlers, map, notice, listeners;
  const coords = { x: 1, y: 2, z: 12 };
  const newTile = () => ({ src: 'first', parentNode: {} });
  const fail = tile => {
    handlers.tileerror({ tile, coords });
    vi.runAllTimers();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    handlers = {};
    listeners = {};
    vi.stubGlobal('window', { addEventListener: (name, fn) => { listeners[name] = fn; } });
    vi.stubGlobal('document', { addEventListener: () => {} });
    const layer = { on: (name, fn) => { handlers[name] = fn; }, addTo: vi.fn(), getTileUrl: () => 'primary' };
    vi.stubGlobal('L', { tileLayer: () => layer, Util: { template: () => 'fallback' } });
    notice = { addTo: vi.fn(() => notice), remove: vi.fn() };
    vi.spyOn(OsmTiles, 'createNotice').mockReturnValue(notice);
    map = { getSize: () => ({ x: 300 }), once: vi.fn() };
    map.layer = OsmTiles.addTo(map);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('失敗したタイルを再試行し、最後は代替サーバーから読み込む', () => {
    const tile = newTile();
    fail(tile);
    expect(tile.src).toBe('primary');
    fail(tile);
    expect(tile.src).toBe('primary');
    fail(tile);
    expect(tile.src).toBe('fallback');
    expect(notice.addTo).not.toHaveBeenCalled();
  });

  it('すべて失敗した場合だけ知らせ、通信が戻ったら読み直す', () => {
    const tile = newTile();
    for (let i = 0; i < 4; i++) fail(tile);
    expect(notice.addTo).toHaveBeenCalledTimes(1);
    listeners.online();
    expect(tile.src).toBe('primary');
    expect(notice.remove).toHaveBeenCalled();
  });

  it('画面外に出たタイルは再試行しない', () => {
    const tile = newTile();
    tile.parentNode = null;
    fail(tile);
    expect(tile.src).toBe('first');
  });

  it('非表示の地図では、表示されるまで読み込まない', () => {
    const hidden = { getSize: () => ({ x: 0 }), once: vi.fn() };
    map.layer.addTo.mockClear();
    const layer = OsmTiles.addTo(hidden);
    expect(layer.addTo).not.toHaveBeenCalled();
    hidden.once.mock.calls[0][1]();
    expect(layer.addTo).toHaveBeenCalledWith(hidden);
  });
});
