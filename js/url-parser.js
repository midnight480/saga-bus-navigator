/**
 * URLParser - テキスト内のURLを検出してハイパーリンク化する
 * 
 * 責務:
 * - HTTP・HTTPSプロトコルのURL検出
 * - セキュリティ属性付きハイパーリンクへの変換
 * - 複数URLの一括処理
 * 
 * Feature: alert-enhancement
 * Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5
 */
class URLParser {
  /**
   * URL検出用の正規表現
   * HTTP・HTTPSプロトコルのURLを検出する
   * 
   * パターン説明:
   * - https?:// - http:// または https://
   * - それに続く、空白・HTML特殊文字・日本語など以外の文字列
   *   （「https://example.com/をご覧ください」のように、URLの直後に文章が続くことがあるため）
   */
  static URL_REGEX = /https?:\/\/[!#-;=?-Z_a-z~]+/gi;

  /** HTML形式のお知らせかどうかの判定に使う正規表現 */
  static HTML_REGEX = /<\/?(a|br|p|div|span|b|strong|i|em|u|font|ul|ol|li)(\s[^>]*)?\/?>/i;

  /**
   * テキスト内のURLを検出してハイパーリンク化する
   * @param {string} text - 処理対象のテキスト
   * @returns {string} URLがハイパーリンク化されたHTML文字列
   */
  static parseURLs(text) {
    if (!text || typeof text !== 'string') {
      return text || '';
    }

    // URLを検出して置換
    return text.replace(URLParser.URL_REGEX, (url) => {
      return URLParser.createSecureLink(url, url);
    });
  }

  /**
   * セキュリティ属性付きのハイパーリンクを作成
   * @param {string} url - リンク先URL
   * @param {string} displayText - 表示テキスト
   * @returns {string} セキュリティ属性付きのaタグHTML
   */
  static createSecureLink(url, displayText) {
    // URLをエスケープしてXSS攻撃を防ぐ
    const escapedUrl = URLParser.escapeHtml(url);
    const escapedText = URLParser.escapeHtml(displayText);
    
    return `<a href="${escapedUrl}" target="_blank" rel="noopener noreferrer">${escapedText}</a>`;
  }

  /**
   * HTML特殊文字をエスケープ
   * @param {string} text - エスケープ対象のテキスト
   * @returns {string} エスケープされたテキスト
   */
  static escapeHtml(text) {
    if (!text || typeof text !== 'string') {
      return text || '';
    }
    
    const htmlEntities = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    };
    
    return text.replace(/[&<>"']/g, (char) => htmlEntities[char]);
  }

  /**
   * テキスト内のリンクをハイパーリンクのDOMノードに変換したFragmentを作成する
   * 文字として書かれたURLと、HTMLの<a href>の両方に対応する
   * @param {string} text - 処理対象のテキスト
   * @returns {DocumentFragment} リンクがaタグに変換されたFragment
   */
  static parseURLsToNodes(text) {
    const fragment = document.createDocumentFragment();
    if (!text || typeof text !== 'string') {
      return fragment;
    }
    if (URLParser.HTML_REGEX.test(text)) {
      // DOMParserの文書内ではスクリプトは実行されず、画像なども読み込まれない
      const body = new DOMParser().parseFromString(text, 'text/html').body;
      URLParser.appendHtml(fragment, body);
    } else {
      URLParser.appendText(fragment, text);
    }
    return fragment;
  }

  /**
   * HTMLから文字・改行・http(s)のリンクだけを取り出して追加する（その他のタグや属性は捨てる）
   */
  static appendHtml(parent, source) {
    source.childNodes.forEach(node => {
      if (node.nodeType === 3) {
        URLParser.appendText(parent, node.data);
        return;
      }
      if (node.nodeType !== 1 || /^(script|style)$/i.test(node.tagName)) return;

      const tag = node.tagName.toLowerCase();
      const href = tag === 'a' ? (node.getAttribute('href') || '').trim() : '';
      if (tag === 'br') {
        parent.appendChild(document.createElement('br'));
      } else if (URLParser.isValidURL(href)) {
        parent.appendChild(URLParser.createLinkElement(href, node.textContent.trim() || href));
      } else {
        if (/^(p|div|li)$/.test(tag) && parent.childNodes.length > 0) {
          parent.appendChild(document.createElement('br'));
        }
        URLParser.appendHtml(parent, node);
      }
    });
  }

  /** 文字として書かれたURLをリンクに変えながら追加する */
  static appendText(parent, text) {
    let lastIndex = 0;
    for (const match of text.matchAll(URLParser.URL_REGEX)) {
      const url = URLParser.trimTrailingPunctuation(match[0]);
      if (!URLParser.isValidURL(url)) continue;
      parent.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      parent.appendChild(URLParser.createLinkElement(url, url));
      lastIndex = match.index + url.length;
    }
    parent.appendChild(document.createTextNode(text.slice(lastIndex)));
  }

  /** 文末の句読点や、対応する「(」のない「)」をURLから除く */
  static trimTrailingPunctuation(url) {
    let result = url;
    while (/[.,;:!?'"]$/.test(result) ||
      (result.endsWith(')') && result.split(')').length > result.split('(').length)) {
      result = result.slice(0, -1);
    }
    return result;
  }

  static createLinkElement(url, label) {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = label;
    return a;
  }

  /**
   * テキスト内のURL数をカウント
   * @param {string} text - 処理対象のテキスト
   * @returns {number} 検出されたURL数
   */
  static countURLs(text) {
    if (!text || typeof text !== 'string') {
      return 0;
    }
    
    const matches = text.match(URLParser.URL_REGEX);
    return matches ? matches.length : 0;
  }

  /**
   * テキスト内のURLを抽出
   * @param {string} text - 処理対象のテキスト
   * @returns {string[]} 検出されたURLの配列
   */
  static extractURLs(text) {
    if (!text || typeof text !== 'string') {
      return [];
    }
    
    const matches = text.match(URLParser.URL_REGEX);
    return matches || [];
  }

  /**
   * URLが有効かどうかを検証
   * @param {string} url - 検証対象のURL
   * @returns {boolean} 有効なURLの場合true
   */
  static isValidURL(url) {
    if (!url || typeof url !== 'string') {
      return false;
    }
    
    try {
      const urlObj = new URL(url);
      return urlObj.protocol === 'http:' || urlObj.protocol === 'https:';
    } catch {
      return false;
    }
  }
}

// グローバルスコープに公開
if (typeof window !== 'undefined') {
  window.URLParser = URLParser;
}

// Node.js環境でのエクスポート
if (typeof module !== 'undefined' && module.exports) {
  module.exports = URLParser;
}
