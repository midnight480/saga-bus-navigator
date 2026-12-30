/**
 * フッターページコントローラー
 * 使い方モーダルとお問い合わせモーダルを管理
 */
class FooterPagesController {
  constructor() {
    this.usageModal = null;
    this.contactModal = null;
    this.apiModal = null;
    this.activeTab = 'usage';
    this.activeApiTab = 'api-overview';
    this.previousFocus = null;
    this.translationManager = null;
    this.init();
    this.setupTranslationManager();
  }
  
  /**
   * TranslationManagerの参照を取得
   */
  setupTranslationManager() {
    // グローバルスコープからTranslationManagerを取得
    const tryGetTranslationManager = () => {
      if (typeof window !== 'undefined' && window.uiController && window.uiController.translationManager) {
        this.translationManager = window.uiController.translationManager;
        return true;
      } else if (typeof window !== 'undefined' && window.translationManager) {
        this.translationManager = window.translationManager;
        return true;
      }
      return false;
    };
    
    // 即座に試行
    if (!tryGetTranslationManager()) {
      // uiControllerがまだ初期化されていない場合、少し待ってから再試行
      let retryCount = 0;
      const maxRetries = 50; // 最大5秒待機（100ms × 50回）
      const checkInterval = setInterval(() => {
        if (tryGetTranslationManager() || retryCount >= maxRetries) {
          clearInterval(checkInterval);
        }
        retryCount++;
      }, 100);
    }
    
    // 言語変更イベントをリッスン
    if (typeof window !== 'undefined') {
      window.addEventListener('languageChanged', () => {
        this.updateModalTranslations();
      });
    }
  }
  
  /**
   * モーダル内の翻訳を更新
   */
  updateModalTranslations() {
    if (!this.translationManager) return;
    
    // 開いているモーダル内の翻訳を更新
    if (this.usageModal && !this.usageModal.hasAttribute('hidden')) {
      this.translationManager.updateDOMTranslations();
    }
    if (this.contactModal && !this.contactModal.hasAttribute('hidden')) {
      this.translationManager.updateDOMTranslations();
    }
    if (this.apiModal && !this.apiModal.hasAttribute('hidden')) {
      this.translationManager.updateDOMTranslations();
    }
    if (this.mcpModal && !this.mcpModal.hasAttribute('hidden')) {
      this.translationManager.updateDOMTranslations();
    }
    if (this.updatesModal && !this.updatesModal.hasAttribute('hidden')) {
      this.translationManager.updateDOMTranslations();
      this.renderUpdates();
    }
  }

  /**
   * 初期化処理
   */
  init() {
    this.cacheElements();
    this.attachEventListeners();
  }

  /**
   * DOM要素をキャッシュ
   */
  cacheElements() {
    // モーダル要素
    this.usageModal = document.getElementById('usage-modal');
    this.contactModal = document.getElementById('contact-modal');
    this.apiModal = document.getElementById('api-modal');
    this.mcpModal = document.getElementById('mcp-modal');
    this.updatesModal = document.getElementById('updates-modal');
    
    // リンク要素
    this.usageLink = document.querySelector('a[href="#usage"]');
    this.contactLink = document.querySelector('a[href="#contact"]');
    this.apiLink = document.querySelector('a[href="#api"]');
    this.mcpLink = document.querySelector('a[href="#mcp"]');
    this.updatesLink = document.querySelector('a[href="#updates"]');
    
    if (!this.usageModal || !this.contactModal || !this.apiModal || !this.mcpModal) {
      console.warn('モーダル要素が見つかりません');
    }
  }

  /**
   * 使い方モーダルを開く
   */
  openUsageModal() {
    this.openModal(this.usageModal);
  }

  /**
   * 使い方の「ホーム画面に追加する」を開く
   */
  openInstallHelp() {
    this.switchTab('usage');
    this.openUsageModal();
    document.getElementById('install-help').scrollIntoView();
  }

  /**
   * お問い合わせモーダルを開く
   */
  openContactModal() {
    this.openModal(this.contactModal);
  }

  /**
   * APIドキュメントモーダルを開く
   */
  openApiModal() {
    this.openModal(this.apiModal);
  }

  /**
   * MCPドキュメントモーダルを開く
   */
  openMcpModal() {
    this.openModal(this.mcpModal);
  }

  /**
   * 更新履歴モーダルを開く
   */
  openUpdatesModal() {
    this.renderUpdates();
    this.openModal(this.updatesModal);
  }

  /**
   * 更新履歴（js/update-history.js）を、表示中の言語で描く
   */
  renderUpdates() {
    const language = this.translationManager && this.translationManager.getLanguage() === 'en' ? 'en' : 'ja';
    const format = new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'ja-JP', { dateStyle: 'long', timeZone: 'UTC' });
    const sections = window.UPDATE_HISTORY.map(({ date, items }) => {
      const section = document.createElement('section');
      section.className = 'usage-section';
      const heading = document.createElement('h3');
      heading.className = 'usage-heading';
      const time = document.createElement('time');
      time.dateTime = date;
      time.textContent = format.format(new Date(date));
      heading.append(time);
      const list = document.createElement('ul');
      list.className = 'usage-steps';
      list.append(...items.map(item => {
        const row = document.createElement('li');
        row.textContent = item[language];
        return row;
      }));
      section.append(heading, list);
      return section;
    });
    document.getElementById('updates-list').replaceChildren(...sections);
  }

  /**
   * モーダルを開く
   * @param {HTMLElement} modal - 開くモーダル要素
   */
  openModal(modal) {
    if (!modal) return;
    
    // 現在のフォーカスを保存
    this.previousFocus = document.activeElement;
    
    // モーダル表示
    modal.removeAttribute('hidden');
    
    // 翻訳を更新（モーダルが表示された後に実行）
    if (this.translationManager) {
      // 少し遅延させて、DOMが完全に表示された後に翻訳を適用
      setTimeout(() => {
        this.translationManager.updateDOMTranslations();
      }, 0);
    }
    
    // bodyのスクロール無効化
    document.body.style.overflow = 'hidden';
    
    // フォーカス移動
    const firstFocusable = modal.querySelector('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    if (firstFocusable) {
      firstFocusable.focus();
    }
    
    // フォーカストラップ設定
    this.setupFocusTrap(modal);
  }

  /**
   * モーダルを閉じる
   * @param {HTMLElement} modal - 閉じるモーダル要素
   */
  closeModal(modal) {
    if (!modal) return;
    
    // モーダル非表示
    modal.setAttribute('hidden', '');
    
    // bodyのスクロール有効化
    document.body.style.overflow = '';
    
    // フォーカスを戻す
    if (this.previousFocus) {
      this.previousFocus.focus();
      this.previousFocus = null;
    }
  }

  /**
   * タブを切り替える
   * @param {string} tabName - 切り替え先のタブ名
   * @param {HTMLElement} modal - タブが属するモーダル要素（オプション）
   */
  switchTab(tabName, modal = null) {
    // モーダルが指定されていない場合は、使い方モーダルのタブとして扱う
    const targetModal = modal || this.usageModal;
    
    // ボタンの状態更新
    const tabButtons = targetModal.querySelectorAll('.footer-tab-button');
    tabButtons.forEach(button => {
      const isActive = button.dataset.tab === tabName;
      button.classList.toggle('active', isActive);
      button.setAttribute('aria-selected', isActive.toString());
    });
    
    // コンテンツの表示切り替え
    const tabContents = targetModal.querySelectorAll('.footer-tab-content');
    tabContents.forEach(content => {
      const isActive = content.id === `${tabName}-tab`;
      content.classList.toggle('active', isActive);
      
      if (isActive) {
        content.removeAttribute('hidden');
      } else {
        content.setAttribute('hidden', '');
      }
    });
    
    // アクティブタブを記録
    if (targetModal === this.apiModal) {
      this.activeApiTab = tabName;
    } else {
      this.activeTab = tabName;
    }
  }

  /**
   * フォーカストラップを設定
   * @param {HTMLElement} modal - モーダル要素
   */
  setupFocusTrap(modal) {
    const focusableElements = modal.querySelectorAll(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );
    
    if (focusableElements.length === 0) return;
    
    const firstElement = focusableElements[0];
    const lastElement = focusableElements[focusableElements.length - 1];
    
    // 既存のリスナーを削除するため、新しいハンドラーを作成
    const handleKeyDown = (e) => {
      if (e.key !== 'Tab') return;
      
      if (e.shiftKey) {
        // Shift + Tab
        if (document.activeElement === firstElement) {
          e.preventDefault();
          lastElement.focus();
        }
      } else {
        // Tab
        if (document.activeElement === lastElement) {
          e.preventDefault();
          firstElement.focus();
        }
      }
    };
    
    // モーダルにイベントリスナーを追加
    modal.addEventListener('keydown', handleKeyDown);
  }

  /**
   * イベントリスナーを設定
   */
  attachEventListeners() {
    // フッターリンククリック
    if (this.usageLink) {
      this.usageLink.addEventListener('click', (e) => {
        e.preventDefault();
        this.openUsageModal();
      });
    }
    
    if (this.contactLink) {
      this.contactLink.addEventListener('click', (e) => {
        e.preventDefault();
        this.openContactModal();
      });
    }
    
    if (this.apiLink) {
      this.apiLink.addEventListener('click', (e) => {
        e.preventDefault();
        this.openApiModal();
      });
    }
    
    if (this.mcpLink) {
      this.mcpLink.addEventListener('click', (e) => {
        e.preventDefault();
        this.openMcpModal();
      });
    }
    
    if (this.updatesLink) {
      this.updatesLink.addEventListener('click', (e) => {
        e.preventDefault();
        this.openUpdatesModal();
      });
    }
    
    // モーダル閉じる処理
    this.attachCloseListeners(this.usageModal);
    this.attachCloseListeners(this.contactModal);
    this.attachCloseListeners(this.apiModal);
    this.attachCloseListeners(this.mcpModal);
    this.attachCloseListeners(this.updatesModal);
    
    // タブ切り替え
    this.attachTabListeners();
  }

  /**
   * モーダルの閉じるイベントリスナーを設定
   * @param {HTMLElement} modal - モーダル要素
   */
  attachCloseListeners(modal) {
    if (!modal) return;
    
    // 閉じるボタン
    const closeButton = modal.querySelector('.footer-modal-close');
    if (closeButton) {
      closeButton.addEventListener('click', () => this.closeModal(modal));
    }
    
    // オーバーレイクリック
    const overlay = modal.querySelector('.footer-modal-overlay');
    if (overlay) {
      overlay.addEventListener('click', () => this.closeModal(modal));
    }
    
    // ESCキー
    modal.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.closeModal(modal);
      }
    });
  }

  /**
   * タブのイベントリスナーを設定
   */
  attachTabListeners() {
    // 使い方モーダルのタブ
    if (this.usageModal) {
      const usageTabButtons = this.usageModal.querySelectorAll('.footer-tab-button');
      usageTabButtons.forEach(button => {
        button.addEventListener('click', () => {
          const tabName = button.dataset.tab;
          this.switchTab(tabName, this.usageModal);
        });
      });
    }
    
    // APIモーダルのタブ
    if (this.apiModal) {
      const apiTabButtons = this.apiModal.querySelectorAll('.footer-tab-button');
      apiTabButtons.forEach(button => {
        button.addEventListener('click', () => {
          const tabName = button.dataset.tab;
          this.switchTab(tabName, this.apiModal);
        });
      });
    }
    
    // MCPモーダルのタブ
    if (this.mcpModal) {
      const mcpTabButtons = this.mcpModal.querySelectorAll('.footer-tab-button');
      mcpTabButtons.forEach(button => {
        button.addEventListener('click', () => {
          const tabName = button.dataset.tab;
          this.switchTab(tabName, this.mcpModal);
        });
      });
    }
  }
}


// 初期化
document.addEventListener('DOMContentLoaded', () => {
  window.footerPages = new FooterPagesController();
});
