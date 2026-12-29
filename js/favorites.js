/**
 * FavoritesStore - お気に入り（よく乗る路線・よく使う区間）の保存
 * この端末のlocalStorageに保存し（サーバーへの保存はFavoritesBackup）、変更時に'favoritesChanged'イベントを発火する。
 */
class FavoritesStore {
  constructor(storage = null) {
    this.STORAGE_KEY = 'favorites';
    this.storage = storage || FavoritesStore.defaultStorage();
    this.data = this.read();
    // 別タブでの変更を反映する
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', event => {
        if (event.key === this.STORAGE_KEY) {
          this.data = this.read();
          this.notify();
        }
      });
    }
  }

  static defaultStorage() {
    try {
      return window.localStorage;
    } catch (error) {
      return null; // Cookie等がブロックされている場合は保存せずに動作する
    }
  }

  read() {
    let saved = null;
    try {
      saved = JSON.parse(this.storage.getItem(this.STORAGE_KEY));
    } catch (error) {
      saved = null;
    }
    const routes = saved && Array.isArray(saved.routes) ? saved.routes : [];
    const trips = saved && Array.isArray(saved.trips) ? saved.trips : [];
    return {
      routes: routes.filter(id => typeof id === 'string'),
      trips: trips.filter(t => t && typeof t.from === 'string' && typeof t.to === 'string')
    };
  }

  save() {
    try {
      this.storage.setItem(this.STORAGE_KEY, JSON.stringify(this.data));
    } catch (error) {
      console.warn('[FavoritesStore] お気に入りを保存できませんでした:', error);
    }
    this.notify();
  }

  notify() {
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('favoritesChanged'));
  }

  getRoutes() {
    return this.data.routes.slice();
  }

  getTrips() {
    return this.data.trips.slice();
  }

  /** まとめて置き換える（バックアップからの復元用） */
  replace({ routes, trips }) {
    this.data = { routes: routes.slice(), trips: trips.slice() };
    this.save();
  }

  hasRoute(routeId) {
    return this.data.routes.includes(routeId);
  }

  hasTrip(from, to) {
    return this.data.trips.some(t => t.from === from && t.to === to);
  }

  /** @returns {boolean} 切り替え後に登録されているか */
  toggleRoute(routeId) {
    const registered = this.hasRoute(routeId);
    this.data.routes = registered
      ? this.data.routes.filter(id => id !== routeId)
      : [...this.data.routes, routeId];
    this.save();
    return !registered;
  }

  /** @returns {boolean} 切り替え後に登録されているか */
  toggleTrip(from, to) {
    const registered = this.hasTrip(from, to);
    this.data.trips = registered
      ? this.data.trips.filter(t => !(t.from === from && t.to === to))
      : [...this.data.trips, { from, to }];
    this.save();
    return !registered;
  }
}

if (typeof window !== 'undefined') window.FavoritesStore = FavoritesStore;
if (typeof module !== 'undefined' && module.exports) module.exports = FavoritesStore;
