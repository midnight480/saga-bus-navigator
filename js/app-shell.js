/**
 * AppShell - メニュー（画面）の切り替え
 * URLのハッシュ（#/search, #/routes?route=... など）と表示中の画面を対応させる。
 */
class AppShell {
  constructor() {
    this.VIEWS = ['search', 'routes', 'live', 'stops', 'favorites', 'help'];
    this.controllers = {};
    this.current = null;
    this.ready = false;
    window.addEventListener('hashchange', () => this.applyLocation());
    this.applyLocation();
  }

  /** データ読み込み後に各画面を用意する */
  initializeViews(dataLoader, stopGroups) {
    const context = {
      dataLoader,
      stopGroups,
      colors: new RouteColors(dataLoader.routes),
      routeById: new Map(dataLoader.routes.map(route => [route.route_id, route]))
    };
    window.favorites = window.favorites || new FavoritesStore();
    window.searchView = new SearchView(context);
    window.networkView = new NetworkView(context);
    window.liveView = new LiveView(context);
    window.stopListView = new StopListView(context);
    window.favoritesView = new FavoritesView(context);
    window.favoritesBackupView = new FavoritesBackupView(new FavoritesBackup(window.favorites));
    this.controllers = {
      search: window.searchView,
      routes: window.networkView,
      live: window.liveView,
      stops: window.stopListView,
      favorites: window.favoritesView
    };
    this.ready = true;
    this.applyLocation();
  }

  /** ハッシュから画面名とパラメータを取り出す */
  static parseHash(hash) {
    const match = /^#\/([a-z]+)(?:\?(.*))?$/.exec(hash || '');
    return match ? { view: match[1], params: new URLSearchParams(match[2] || '') } : null;
  }

  navigate(view, params = {}) {
    const query = new URLSearchParams(params).toString();
    const hash = `#/${view}${query ? `?${query}` : ''}`;
    if (window.location.hash === hash) this.applyLocation();
    else window.location.hash = hash;
  }

  applyLocation() {
    const parsed = AppShell.parseHash(window.location.hash);
    // #usageなど画面以外のハッシュでは、表示中の画面を変えない
    if (!parsed && this.current && !this.ready) return;
    const view = parsed && this.VIEWS.includes(parsed.view) ? parsed.view : (this.current || 'search');
    const changed = this.current !== view;
    this.current = view;
    document.body.dataset.view = view;

    document.querySelectorAll('.view').forEach(element => {
      element.hidden = element.dataset.view !== view;
    });
    document.querySelectorAll('.app-nav a').forEach(link => {
      // 停留所の一覧は、メニューでは「バス位置」の中の画面として扱う
      if (link.dataset.view === (view === 'stops' ? 'live' : view)) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    if (changed) window.scrollTo(0, 0);
    // ヘルプは静的な画面なのでコントローラーを持たない
    if (this.ready && this.controllers[view]) this.controllers[view].show(parsed ? parsed.params : new URLSearchParams());
  }
}

window.AppShell = AppShell;
document.addEventListener('DOMContentLoaded', () => {
  if (document.querySelector('.app-nav')) window.appShell = new AppShell();
});
