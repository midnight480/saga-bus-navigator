/**
 * ViewUtils - 各画面で共通に使う表示用の関数
 */
const ViewUtils = {
  /** 翻訳を取得する */
  t(key, params) {
    const manager = window.uiController && window.uiController.translationManager;
    let text = manager ? manager.translate(key) : key;
    // textContentで表示するため、HTMLエスケープせずに置換する
    Object.entries(params || {}).forEach(([name, value]) => {
      text = text.split(`{{${name}}}`).join(String(value));
    });
    return text;
  },

  stopName(name) {
    const manager = window.uiController && window.uiController.translationManager;
    return manager ? manager.translateBusStop(name) : name;
  },

  routeName(name) {
    const manager = window.uiController && window.uiController.translationManager;
    return manager ? manager.translateRouteName(name) : name;
  },

  headsign(name) {
    const manager = window.uiController && window.uiController.translationManager;
    return manager ? manager.translateHeadsign(name) : name;
  },

  operatorName(name) {
    const manager = window.uiController && window.uiController.translationManager;
    return manager ? manager.translateOperator(name) : name;
  },

  /**
   * 要素を作る
   * @param {string} tag - タグ名（'button.primary'のようにクラスを付けられる）
   * @param {Object} props - on〜はイベント、それ以外は属性
   * @param {...(Node|string|null)} children - 文字列はテキストとして追加する
   */
  h(tag, props = {}, ...children) {
    const [name, ...classes] = tag.split('.');
    const element = document.createElement(name);
    if (classes.length > 0) element.className = classes.join(' ');
    if (name === 'button') element.type = 'button';
    Object.entries(props || {}).forEach(([key, value]) => {
      if (value === null || value === undefined || value === false) return;
      if (key.startsWith('on')) element.addEventListener(key.slice(2), value);
      else if (key === 'color') element.style.setProperty('--route-color', value);
      else element.setAttribute(key, value === true ? '' : value);
    });
    children.flat().forEach(child => {
      if (child !== null && child !== undefined && child !== false) element.append(child);
    });
    return element;
  },

  /** お気に入りの星ボタン */
  starButton(registered, label, onToggle) {
    const { h, t } = ViewUtils;
    return h('button.star-button', {
      'aria-pressed': String(registered),
      'aria-label': t(registered ? 'favorites.remove_aria' : 'favorites.add_aria', { name: label }),
      onclick: event => {
        event.stopPropagation();
        onToggle();
      }
    }, registered ? '★' : '☆');
  },

  routeStar(routeId, routeName) {
    const store = window.favorites;
    return ViewUtils.starButton(store.hasRoute(routeId), ViewUtils.routeName(routeName),
      () => store.toggleRoute(routeId));
  },

  /** 再描画でフォーカスが失われないように、同じ位置の操作対象へ戻す */
  rerender(container, children) {
    const selector = 'button, input, select, a';
    const index = Array.from(container.querySelectorAll(selector)).indexOf(document.activeElement);
    container.replaceChildren(...children.flat().filter(Boolean));
    if (index >= 0) {
      const target = container.querySelectorAll(selector)[index];
      if (target) target.focus({ preventScroll: true });
    }
  },

  /** 背景を抑えた地図を作る（路線の線を見やすくするため） */
  createQuietMap(containerId, options = {}) {
    const map = L.map(containerId, {
      center: [33.2635, 130.3005], zoom: 11, minZoom: 6, maxZoom: 18, preferCanvas: true, ...options
    });
    OsmTiles.addTo(map);
    return map;
  }
};

window.ViewUtils = ViewUtils;
