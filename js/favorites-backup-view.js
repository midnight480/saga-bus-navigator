/**
 * FavoritesBackupView - お気に入り画面の「バックアップ」
 */
class FavoritesBackupView {
  constructor(backup) {
    this.backup = backup;
    this.panel = document.getElementById('favorite-backup');
    this.offer = document.getElementById('favorite-restore');
    this.offeredKey = null; // 復元用リンクで開いたときのキー。確認するまで何も変更しない
    this.message = null;
    this.confirming = false;
    ['favoritesBackupChanged', 'languageChanged'].forEach(name => window.addEventListener(name, () => this.render()));
    this.render();
  }

  /** 復元用リンクで開かれた */
  offerRestore(key) {
    this.offeredKey = FavoritesBackup.parseKey(key);
    this.message = this.offeredKey ? null : 'bad_link';
    // キーを画面のアドレスや履歴に残さない
    window.history.replaceState(null, '', '#/favorites');
    this.render();
  }

  render() {
    this.renderOffer();
    this.renderPanel();
  }

  /** 通信中は押せないようにし、終わったら結果を表示する */
  action(label, className, task) {
    const { h, t } = ViewUtils;
    return h(`button.${className}`, {
      onclick: async event => {
        event.currentTarget.disabled = true;
        this.message = null;
        this.message = await task();
        this.confirming = false;
        this.render();
      }
    }, t(label));
  }

  async restore(key) {
    const result = await this.backup.restore(key);
    if (result !== 'failed') this.offeredKey = null;
    return result;
  }

  renderOffer() {
    const { h, t } = ViewUtils;
    this.offer.hidden = !this.offeredKey;
    if (!this.offeredKey) {
      this.offer.replaceChildren();
      return;
    }
    const key = this.offeredKey;
    ViewUtils.rerender(this.offer, [
      h('h2.section-title', {}, t('backup.offer_title')),
      h('p', {}, t('backup.offer')),
      this.message && h('p.backup-message', { role: 'status' }, t(`backup.${this.message}`)),
      h('div.route-detail-actions', {},
        this.action('backup.restore', 'primary-button', () => this.restore(key)),
        h('button.text-button', {
          onclick: () => {
            this.offeredKey = null;
            this.message = null;
            this.render();
          }
        }, t('backup.cancel'))),
      h('p.empty-note', {}, t('backup.home_screen_note'))
    ]);
  }

  renderPanel() {
    const { h, t } = ViewUtils;
    const { link, failed, lost } = this.backup;
    const message = this.offeredKey ? null : this.message || (lost && !link ? 'lost' : null);
    ViewUtils.rerender(this.panel, [
      message && h('p.backup-message', { role: 'status' }, t(`backup.${message}`)),
      ...(link ? this.linkedRows(link, failed) : this.unlinkedRows())
    ]);
  }

  unlinkedRows() {
    const { h, t } = ViewUtils;
    const input = h('input.form-input', {
      type: 'text', 'aria-label': t('backup.link'), placeholder: t('backup.paste'), autocomplete: 'off'
    });
    return [
      h('p', {}, t('backup.intro')),
      h('p.empty-note', {}, t('backup.privacy')),
      this.action('backup.create', 'secondary-button', async () => ((await this.backup.create()) ? 'created' : 'failed')),
      h('details.backup-restore', {},
        h('summary', {}, t('backup.have_link')),
        input,
        this.action('backup.restore', 'secondary-button', async () => {
          const key = FavoritesBackup.parseKey(input.value);
          return key ? this.restore(key) : 'bad_link';
        }))
    ];
  }

  linkedRows(link, failed) {
    const { h, t } = ViewUtils;
    const input = h('input.form-input', { type: 'text', readonly: true, value: link, 'aria-label': t('backup.link'), onfocus: () => input.select() });
    const show = message => {
      this.message = message;
      this.render();
    };
    return [
      h('p', { role: 'status' }, t(failed ? 'backup.waiting' : 'backup.active')),
      h('p.empty-note', {}, t('backup.link_note')),
      input,
      h('div.route-detail-actions', {},
        navigator.share && h('button.secondary-button', {
          onclick: () => navigator.share({ title: t('backup.share_title'), url: link }).catch(() => {})
        }, t('backup.share')),
        h('button.secondary-button', {
          onclick: async () => {
            try {
              await navigator.clipboard.writeText(link);
              show('copied');
            } catch (error) {
              input.focus(); // コピーできない環境では、選択して手でコピーしてもらう
            }
          }
        }, t('backup.copy'))),
      this.confirming
        ? h('div.backup-confirm', {},
          h('p', {}, t('backup.delete_confirm')),
          h('div.route-detail-actions', {},
            this.action('backup.delete_yes', 'secondary-button', async () => ((await this.backup.remove()) ? 'deleted' : 'failed')),
            h('button.text-button', { onclick: () => { this.confirming = false; this.render(); } }, t('backup.cancel'))))
        : h('button.text-button', { onclick: () => { this.confirming = true; show(null); } }, t('backup.delete'))
    ];
  }
}

window.FavoritesBackupView = FavoritesBackupView;
