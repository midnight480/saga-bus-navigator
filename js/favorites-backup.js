/**
 * FavoritesBackup - お気に入りのバックアップ（希望した人だけ）
 * サーバーに保存し、復元用リンクを開くと戻せる。同じリンクを使う端末どうしでは内容がそろう。
 * 状態が変わると'favoritesBackupChanged'イベントを発火する。
 */
class FavoritesBackup {
  constructor(store, storage = FavoritesStore.defaultStorage()) {
    this.STORAGE_KEY = 'favoritesBackup';
    this.store = store;
    this.storage = storage;
    this.failed = false; // 直前の保存に失敗したか
    this.lost = false; // サーバーからなくなっていたか
    this.queue = Promise.resolve();
    window.addEventListener('favoritesChanged', () => {
      FavoritesBackup.keepStorage();
      this.schedule();
    });
    window.addEventListener('online', () => this.sync(true));
    // 待っている間に画面を閉じても、保存を済ませる
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && this.timer) this.sync();
    });
    this.sync(true);
  }

  /** ブラウザの判断で自動的に消されにくくする。利用者がデータを消した場合は防げない */
  static keepStorage() {
    if (FavoritesBackup.asked || !navigator.storage || !navigator.storage.persist) return;
    FavoritesBackup.asked = true;
    navigator.storage.persist().catch(() => {});
  }

  /** 復元用リンク（またはキー）から、キーを取り出す */
  static parseKey(text) {
    const match = /(?:^|restore=)([A-Za-z0-9_-]{22})(?![A-Za-z0-9_-])/.exec(String(text).trim());
    return match ? match[1] : null;
  }

  static same(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  /** 前回そろえた内容（base）からの、この端末での追加と削除を、remoteに加える */
  static merge(base, local, remote) {
    const mergeList = (name, id) => {
      const ids = list => new Set(list.map(id));
      const before = ids(base[name]);
      const mine = ids(local[name]);
      const theirs = ids(remote[name]);
      return [
        ...remote[name].filter(item => mine.has(id(item)) || !before.has(id(item))),
        ...local[name].filter(item => !before.has(id(item)) && !theirs.has(id(item)))
      ];
    };
    return { routes: mergeList('routes', id => id), trips: mergeList('trips', ({ from, to }) => `${from}\n${to}`) };
  }

  get state() {
    try {
      return JSON.parse(this.storage.getItem(this.STORAGE_KEY));
    } catch (error) {
      return null;
    }
  }

  setState(state) {
    try {
      if (state) this.storage.setItem(this.STORAGE_KEY, JSON.stringify(state));
      else this.storage.removeItem(this.STORAGE_KEY);
    } catch (error) {
      console.warn('[FavoritesBackup] バックアップの設定を保存できませんでした:', error);
    }
  }

  notify() {
    window.dispatchEvent(new CustomEvent('favoritesBackupChanged'));
  }

  get link() {
    const { state } = this;
    return state && `${window.location.origin}/#/favorites?restore=${state.key}`;
  }

  local() {
    return { routes: this.store.getRoutes(), trips: this.store.getTrips() };
  }

  async request(method, key, body) {
    const headers = {};
    if (key) headers.Authorization = `Bearer ${key}`;
    if (body) headers['Content-Type'] = 'application/json';
    const response = await fetch('/api/favorites', {
      method, headers, body: body && JSON.stringify(body), keepalive: true, cache: 'no-store'
    });
    const result = await response.json();
    // 設定ミスなどによる404を「バックアップが消えた」と取り違えない
    if (!response.ok && !['CONFLICT', 'BACKUP_NOT_FOUND'].includes(result.code)) {
      throw new Error(result.error || `HTTP ${response.status}`);
    }
    return result;
  }

  /** 前の通信が終わってから実行する */
  enqueue(task) {
    const result = this.queue.then(task);
    this.queue = result.catch(() => {});
    return result;
  }

  /** 続けて変更したときは、まとめて1回で保存する */
  schedule() {
    if (!this.state) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.sync(), 2000);
  }

  /** @returns {Promise<boolean>} 作成できたか */
  create() {
    return this.enqueue(async () => {
      const favorites = this.local();
      const { key, version } = await this.request('POST', null, { favorites });
      this.lost = false;
      this.failed = false;
      this.setState({ key, version, base: favorites });
      this.schedule(); // 通信中の変更があれば保存する
      this.notify();
      return true;
    }).catch(error => this.report(error));
  }

  /**
   * リンクのバックアップを、この端末のお気に入りに加える。以後の変更も同じ場所に保存する
   * @returns {Promise<'restored'|'not_found'|'failed'>}
   */
  restore(key) {
    return this.enqueue(async () => {
      const remote = await this.request('GET', key);
      if (remote.code) return 'not_found';
      this.lost = false;
      this.setState({ key, version: 0, base: { routes: [], trips: [] } });
      await this.reconcile(remote);
      return 'restored';
    }).catch(error => (this.report(error), 'failed'));
  }

  /** @returns {Promise<boolean>} サーバーから削除できたか */
  remove() {
    return this.enqueue(async () => {
      clearTimeout(this.timer);
      await this.request('DELETE', this.state.key);
      this.setState(null);
      this.failed = false;
      this.notify();
      return true;
    }).catch(error => this.report(error));
  }

  /**
   * @param {boolean} pull - 他の端末での変更も取り込むか。falseなら、この端末に変更があるときだけ通信する
   */
  sync(pull = false) {
    clearTimeout(this.timer);
    this.timer = null;
    return this.enqueue(async () => {
      const { state } = this;
      if (!state) return;
      await this.reconcile(pull ? await this.request('GET', state.key) : { favorites: state.base, version: state.version });
    }).catch(error => this.report(error));
  }

  /** この端末とサーバーの内容をそろえる */
  async reconcile(remote) {
    const { key, base } = this.state;
    for (let attempt = 0; attempt < 5; attempt++) {
      if (remote.code === 'BACKUP_NOT_FOUND') {
        this.setState(null);
        this.lost = true;
        this.notify();
        return;
      }
      const local = this.local();
      const favorites = FavoritesBackup.merge(base, local, remote.favorites);
      let { version } = remote;
      if (!FavoritesBackup.same(favorites, remote.favorites)) {
        const saved = await this.request('PUT', key, { favorites, version });
        if (saved.code) {
          remote = saved;
          continue;
        }
        version = saved.version;
      }
      this.setState({ key, version, base: favorites });
      this.failed = false;
      // 通信中にこの端末で変更されていれば、それも残す
      const current = FavoritesBackup.merge(local, this.local(), favorites);
      if (!FavoritesBackup.same(current, this.local())) this.store.replace(current);
      if (!FavoritesBackup.same(current, favorites)) this.schedule();
      this.notify();
      return;
    }
    throw new Error('他の端末の変更と重なり、保存できませんでした');
  }

  report(error) {
    console.warn('[FavoritesBackup] 通信に失敗しました:', error);
    this.failed = true;
    this.notify();
    return false;
  }
}

if (typeof window !== 'undefined') window.FavoritesBackup = FavoritesBackup;
if (typeof module !== 'undefined' && module.exports) module.exports = FavoritesBackup;
