/**
 * AlertTranslator - 運行情報（お知らせ）の英訳
 * 英訳はサーバー（/api/alert-translations）が配信中のお知らせについて作る。ここでは受け取って原文と対応させる。
 */
class AlertTranslator {
  /** 訳のないお知らせがあっても、この間隔より短くは問い合わせない */
  static RETRY_MS = 60000;

  /** @param {{getLanguage: function(): string}} languageManager */
  constructor(languageManager) {
    this.languageManager = languageManager;
    this.translations = new Map();
    this.requestedAt = -Infinity;
  }

  static key(header, description) {
    return JSON.stringify([header || '', description || '']);
  }

  isNeeded() {
    return this.languageManager.getLanguage() === 'en';
  }

  /** @returns {{header: string, description: string}|null} 英語表示で、訳があるときだけ返す */
  get(alert) {
    if (!this.isNeeded()) return null;
    return this.translations.get(AlertTranslator.key(alert.headerText, alert.descriptionText)) || null;
  }

  /**
   * 訳のないお知らせがあれば、サーバーに問い合わせる
   * @returns {Promise<boolean>} 新しく訳が見つかったらtrue
   */
  async load(alerts) {
    const missing = () => alerts.filter(alert => !this.get(alert)).length;
    const before = missing();
    if (!this.isNeeded() || before === 0 || Date.now() - this.requestedAt < AlertTranslator.RETRY_MS) return false;
    this.requestedAt = Date.now();
    try {
      const response = await fetch('/api/alert-translations');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const { translations } = await response.json();
      translations.forEach(({ source, translation }) => {
        this.translations.set(AlertTranslator.key(source.header, source.description), translation);
      });
      return missing() < before;
    } catch (error) {
      console.warn('[AlertTranslator] 英訳を取得できないため、原文を表示します:', error);
      return false;
    }
  }
}

window.AlertTranslator = AlertTranslator;
