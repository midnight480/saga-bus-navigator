/**
 * RouteColors - 路線ごとの表示色
 * 路線IDの並び順から色相を割り当てるため、絞り込みをしても色は変わらない。
 * 利用者が変更した色はこの端末のlocalStorageに保存する。
 */
class RouteColors {
  constructor(routes = [], storage = null) {
    this.STORAGE_KEY = 'routeColors';
    this.storage = storage || RouteColors.defaultStorage();
    this.custom = this.read();
    this.base = new Map();
    this.operatorByRoute = new Map();

    // 隣り合う路線の色が離れるように黄金角で色相を回し、明るさも3段階に変える
    const tones = [[72, 38], [62, 47], [80, 30]];
    routes
      .map(route => route.route_id)
      .sort()
      .forEach((id, index) => {
        const [saturation, lightness] = tones[index % tones.length];
        this.base.set(id, RouteColors.hslToHex((index * 137.508) % 360, saturation, lightness));
      });
    routes.forEach(route => this.operatorByRoute.set(route.route_id, route.agency_id));

    const operators = Array.from(new Set(routes.map(route => route.agency_id))).sort();
    const operatorPalette = ['#0b7a68', '#c2410c', '#6d28d9', '#1d4ed8', '#a16207', '#be185d'];
    this.operatorColors = new Map(
      operators.map((id, index) => [id, operatorPalette[index % operatorPalette.length]])
    );
  }

  static defaultStorage() {
    try {
      return window.localStorage;
    } catch (error) {
      return null;
    }
  }

  static hslToHex(h, s, l) {
    const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
    const channel = n => {
      const k = (n + h / 30) % 12;
      const value = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      return Math.round(value * 255).toString(16).padStart(2, '0');
    };
    return `#${channel(0)}${channel(8)}${channel(4)}`;
  }

  /** 背景色の上で読みやすい文字色 */
  static textOn(hex) {
    const channel = i => {
      const value = parseInt(hex.slice(i, i + 2), 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    };
    const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
    return luminance > 0.32 ? '#111111' : '#ffffff';
  }

  read() {
    try {
      const saved = JSON.parse(this.storage.getItem(this.STORAGE_KEY)) || {};
      return new Map(Object.entries(saved).filter(([, c]) => /^#[0-9a-f]{6}$/i.test(c)));
    } catch (error) {
      return new Map();
    }
  }

  get(routeId) {
    return this.custom.get(routeId) || this.base.get(routeId) || '#4b5563';
  }

  getByOperator(routeId) {
    return this.operatorColors.get(this.operatorByRoute.get(routeId)) || '#4b5563';
  }

  isCustom(routeId) {
    return this.custom.has(routeId);
  }

  /** 色を変更する。colorがnullの場合は元の色に戻す */
  set(routeId, color) {
    if (color === null) this.custom.delete(routeId);
    else if (/^#[0-9a-f]{6}$/i.test(color)) this.custom.set(routeId, color);
    else return;
    try {
      this.storage.setItem(this.STORAGE_KEY, JSON.stringify(Object.fromEntries(this.custom)));
    } catch (error) {
      console.warn('[RouteColors] 路線の色を保存できませんでした:', error);
    }
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('routeColorsChanged'));
  }
}

if (typeof window !== 'undefined') window.RouteColors = RouteColors;
if (typeof module !== 'undefined' && module.exports) module.exports = RouteColors;
