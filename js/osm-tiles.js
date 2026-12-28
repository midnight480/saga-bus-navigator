/**
 * OsmTiles - OpenStreetMapの地図タイル
 * スマートフォンでは電波の切り替わりやアプリの切り替えで読み込みが中断されやすいため、
 * 失敗したタイルだけを再試行し、それでもだめなら代替サーバーから読み込む。
 */
const OsmTiles = {
  URL: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  FALLBACK_URL: 'https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png',
  // 1・2回目は同じサーバー、3回目は代替サーバー
  RETRY_DELAYS: [1000, 3000, 6000],

  addTo(map, options = {}) {
    const layer = L.tileLayer(OsmTiles.URL, {
      attribution: '© OpenStreetMap contributors',
      maxZoom: 18,
      updateWhenZooming: false, // ズーム途中の不要な読み込みを減らす
      ...options
    });
    const attempts = new WeakMap(); // img要素 -> 失敗した回数
    const failed = new Map(); // すべての再試行に失敗したimg要素 -> 座標
    let notice = null;

    const updateNotice = () => {
      if (failed.size > 0 && !notice) notice = OsmTiles.createNotice(retryFailed).addTo(map);
      else if (failed.size === 0 && notice) {
        notice.remove();
        notice = null;
      }
    };
    const load = (tile, coords, attempt) => {
      const useFallback = attempt >= OsmTiles.RETRY_DELAYS.length;
      tile.src = useFallback ? OsmTiles.fallbackUrl(coords) : layer.getTileUrl(coords);
    };
    const retryFailed = () => {
      const tiles = Array.from(failed);
      failed.clear();
      updateNotice();
      tiles.forEach(([tile, coords]) => {
        attempts.delete(tile);
        load(tile, coords, 0);
      });
    };

    layer.on('tileerror', ({ tile, coords }) => {
      const attempt = (attempts.get(tile) || 0) + 1;
      attempts.set(tile, attempt);
      if (attempt > OsmTiles.RETRY_DELAYS.length) {
        console.warn('[OsmTiles] 地図タイルを読み込めませんでした:', coords);
        failed.set(tile, coords);
        updateNotice();
        return;
      }
      setTimeout(() => {
        // 画面外に出て破棄されたタイルは読み込まない
        if (tile.parentNode) load(tile, coords, attempt);
      }, OsmTiles.RETRY_DELAYS[attempt - 1]);
    });
    layer.on('tileunload', ({ tile }) => {
      attempts.delete(tile);
      if (failed.delete(tile)) updateNotice();
    });

    // 通信が戻ったとき・アプリに戻ってきたときに、欠けたタイルを読み直す
    window.addEventListener('online', retryFailed);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') retryFailed();
    });

    // 非表示の地図では、表示されるまで読み込みを始めない
    if (map.getSize().x > 0) layer.addTo(map);
    else map.once('resize', () => layer.addTo(map));
    return layer;
  },

  fallbackUrl({ x, y, z }) {
    return L.Util.template(OsmTiles.FALLBACK_URL, { s: 'abc'[Math.abs(x + y) % 3], x, y, z });
  },

  createNotice(onRetry) {
    const control = L.control({ position: 'bottomleft' });
    control.onAdd = () => {
      const { h, t } = ViewUtils;
      const element = h('div.tile-notice', { role: 'status' },
        h('span', {}, t('map.tile_failed')),
        h('button.text-button', { onclick: onRetry }, t('map.tile_retry')));
      L.DomEvent.disableClickPropagation(element);
      return element;
    };
    return control;
  }
};

if (typeof window !== 'undefined') window.OsmTiles = OsmTiles;
if (typeof module !== 'undefined' && module.exports) module.exports = OsmTiles;
