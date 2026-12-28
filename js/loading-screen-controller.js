/**
 * LoadingScreenController
 * ローディング画面の表示・非表示、進捗メッセージの更新、エラー表示、タイムアウト処理を制御
 */
class LoadingScreenController {
  constructor() {
    this.loadingScreen = document.getElementById('loading-screen');
    this.loadingMessage = null;
    this.progressBar = null;
    this.progressFill = null;
    this.progressPercent = null;
    this.percent = 0;
    this.loadingError = null;
    this.errorMessage = null;
    this.retryButton = null;
    
    this.timeoutId = null;
    this.warningTimeoutId = null;
    this.startTime = null;
    
    // DOM要素の初期化は遅延実行（テスト時にモック可能にするため）
    this._initializeElements();
  }
  
  _initializeElements() {
    if (this.loadingScreen) {
      this.loadingMessage = this.loadingScreen.querySelector('.loading-message');
      this.progressBar = this.loadingScreen.querySelector('.loading-progress');
      this.progressFill = this.loadingScreen.querySelector('.loading-progress-fill');
      this.progressPercent = this.loadingScreen.querySelector('.loading-percent');
      this.loadingError = this.loadingScreen.querySelector('.loading-error');
      if (this.loadingError) {
        this.errorMessage = this.loadingError.querySelector('.error-message');
        this.retryButton = this.loadingError.querySelector('.retry-button');
      }
    }
  }
  
  /**
   * ローディング画面を表示（スケルトン型）
   */
  show() {
    if (!this.loadingScreen) return;
    
    // スケルトンローディングではblock表示
    this.loadingScreen.style.display = 'block';
    this.loadingScreen.classList.remove('fade-out');
    
    if (this.loadingError) {
      this.loadingError.setAttribute('hidden', '');
    }
    
    // 初期メッセージを設定
    if (this.loadingMessage) {
      this.loadingMessage.textContent = 'データを読み込んでいます...';
    }
    
    this._renderPercent(0);
    
    this.startTime = Date.now();
    
    // フォーカストラップを有効化
    this._enableFocusTrap();
  }
  
  /**
   * ローディング画面を非表示（フェードアウトアニメーション付き）
   */
  hide() {
    if (!this.loadingScreen) return;
    
    this.loadingScreen.classList.add('fade-out');
    
    // フォーカストラップを無効化
    this._disableFocusTrap();
    
    // フェードアウトアニメーション完了後に非表示
    setTimeout(() => {
      if (this.loadingScreen) {
        this.loadingScreen.style.display = 'none';
      }
    }, 300); // CSSのtransition時間と一致
  }
  
  /**
   * 進捗メッセージを更新
   * @param {string} message - 表示するメッセージ
   * @param {number} [percent] - 全体の進捗（0〜100）。省略時はバーを動かさない
   */
  updateProgress(message, percent) {
    // 同じ文言を書き直すとスクリーンリーダーが繰り返し読み上げるため、変化時のみ更新
    if (this.loadingMessage && this.loadingMessage.textContent !== message) {
      this.loadingMessage.textContent = message;
    }
    // 読み込み元の切り替えなどで進捗が後戻りして見えないようにする
    if (percent > this.percent) {
      this._renderPercent(percent);
    }
  }
  
  /**
   * 進捗バーとパーセント表示を更新
   * @param {number} percent - 0〜100
   * @private
   */
  _renderPercent(percent) {
    this.percent = Math.min(percent, 100);
    const rounded = Math.round(this.percent);
    if (this.progressBar) {
      this.progressBar.setAttribute('aria-valuenow', String(rounded));
    }
    if (this.progressFill) {
      // 実際の進捗より少し先へゆっくり伸ばし、重い処理で次の通知が来ない間も進み続けて見せる。
      // 伸びる動き自体はCSSのtransitionが担うため、データ解析と並行して動く
      const ahead = this.percent + (100 - this.percent) * 0.08;
      const target = this.percent > 0 ? ahead : 0;
      this.progressFill.style.transform = `scaleX(${target / 100})`;
    }
    if (this.progressPercent) {
      this.progressPercent.textContent = `${rounded}%`;
    }
  }
  
  /**
   * エラーメッセージを表示
   * @param {string} message - エラーメッセージ
   * @param {Function} retryCallback - リトライボタンクリック時のコールバック
   */
  showError(message, retryCallback) {
    if (this.loadingMessage) {
      this.loadingMessage.textContent = '';
    }
    
    if (this.errorMessage) {
      this.errorMessage.textContent = message;
    }
    
    if (this.loadingError) {
      this.loadingError.removeAttribute('hidden');
    }
    
    // リトライボタンのイベントリスナー
    if (this.retryButton && retryCallback) {
      this.retryButton.onclick = () => {
        if (this.loadingError) {
          this.loadingError.setAttribute('hidden', '');
        }
        this.show();
        retryCallback();
      };
      
      // キーボードフォーカスをリトライボタンに移動
      // 短い遅延を入れてDOMの更新を待つ
      setTimeout(() => {
        if (this.retryButton) {
          this.retryButton.focus();
        }
      }, 100);
    }
  }
  
  /**
   * タイムアウトタイマーを開始
   * @param {number} warningDuration - 警告表示までの時間（ミリ秒）
   * @param {Function} warningCallback - 警告時のコールバック
   */
  startTimeout(warningDuration, warningCallback) {
    // 既存のタイマーをクリア
    this.clearTimeout();
    
    // 30秒警告タイマー
    this.warningTimeoutId = setTimeout(() => {
      if (warningCallback) {
        warningCallback();
      }
    }, warningDuration);
    
    // 60秒エラータイマー
    this.timeoutId = setTimeout(() => {
      this.showError(
        'データの読み込みがタイムアウトしました。再試行してください。',
        () => {
          // リトライ時は親コンテキストから再実行される
          // このコールバックは空でOK（showErrorの第2引数が必要なため）
        }
      );
    }, warningDuration * 2);
  }
  
  /**
   * タイムアウトタイマーをクリア
   */
  clearTimeout() {
    if (this.warningTimeoutId) {
      clearTimeout(this.warningTimeoutId);
      this.warningTimeoutId = null;
    }
    if (this.timeoutId) {
      clearTimeout(this.timeoutId);
      this.timeoutId = null;
    }
  }
  
  /**
   * フォーカストラップを有効化
   * ローディング画面が表示されている間、フォーカスがローディング画面内に留まるようにする
   * @private
   */
  _enableFocusTrap() {
    if (!this.loadingScreen) return;
    
    // フォーカス可能な要素を取得
    this._focusableElements = this.loadingScreen.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    
    // フォーカストラップのイベントリスナーを追加
    this._handleFocusTrap = (e) => {
      if (e.key !== 'Tab') return;
      
      const focusableArray = Array.from(this._focusableElements);
      const firstFocusable = focusableArray[0];
      const lastFocusable = focusableArray[focusableArray.length - 1];
      
      // フォーカス可能な要素がない場合は何もしない
      if (focusableArray.length === 0) {
        e.preventDefault();
        return;
      }
      
      // Shift + Tab: 最初の要素から最後の要素へ
      if (e.shiftKey && document.activeElement === firstFocusable) {
        e.preventDefault();
        lastFocusable.focus();
      }
      // Tab: 最後の要素から最初の要素へ
      else if (!e.shiftKey && document.activeElement === lastFocusable) {
        e.preventDefault();
        firstFocusable.focus();
      }
    };
    
    document.addEventListener('keydown', this._handleFocusTrap);
  }
  
  /**
   * フォーカストラップを無効化
   * @private
   */
  _disableFocusTrap() {
    if (this._handleFocusTrap) {
      document.removeEventListener('keydown', this._handleFocusTrap);
      this._handleFocusTrap = null;
    }
    this._focusableElements = null;
  }
}

// Node.js環境でのエクスポート（テスト用）
if (typeof module !== 'undefined' && module.exports) {
  module.exports = LoadingScreenController;
}
