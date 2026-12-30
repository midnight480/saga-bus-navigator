/**
 * PwaGuide - iPhone・Androidのブラウザで開いた人に、ホーム画面への追加を案内する
 * 「以降表示しない」にチェックするまでは、開くたびに表示する。
 */
class PwaGuide {
  /** 案内する端末。対象外なら null */
  static platform() {
    if (/iPhone/.test(navigator.userAgent)) return 'ios';
    return /Android/.test(navigator.userAgent) ? 'android' : null;
  }

  /** すでにホーム画面から開いている */
  static isInstalled() {
    return navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  }

  static isDismissed() {
    try {
      return localStorage.getItem(PwaGuide.STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  }

  static setDismissed(dismissed) {
    try {
      localStorage.setItem(PwaGuide.STORAGE_KEY, String(dismissed));
    } catch (error) {
      console.warn('案内を表示しない設定を保存できませんでした:', error);
    }
  }

  /** 必要なら表示する。Safariの警告が出ているときは、閉じるのを待つ */
  static start() {
    const platform = PwaGuide.platform();
    if (!platform || PwaGuide.isInstalled() || PwaGuide.isDismissed()) return;
    if (document.querySelector('.safari-warning-overlay')) {
      window.addEventListener('safariWarningClosed', () => PwaGuide.show(platform), { once: true });
    } else {
      PwaGuide.show(platform);
    }
  }

  static show(platform) {
    const { h, t } = ViewUtils;
    // 翻訳を読み込めなかったときは、キーがそのまま返る
    if (t('pwa_guide.title') === 'pwa_guide.title') return;
    const [before, after] = t('pwa_guide.message').split('[PWA]');
    // 閉じた直後にページを離れても残るように、チェックした時点で保存する
    const checkbox = h('input', { type: 'checkbox', onchange: () => PwaGuide.setDismissed(checkbox.checked) });
    const dialog = h('dialog.pwa-guide', { 'aria-labelledby': 'pwa-guide-title' },
      h('h2.section-title', { id: 'pwa-guide-title' }, t('pwa_guide.title')),
      h('p', {}, before,
        h('a', { href: t('pwa_guide.link'), target: '_blank', rel: 'noopener noreferrer' }, 'PWA'),
        after),
      h('p', {}, t(`pwa_guide.${platform}`)),
      h('button.text-button', {
        onclick: () => {
          dialog.close();
          window.footerPages.openInstallHelp();
        }
      }, t('pwa_guide.details')),
      h('label', {}, checkbox, t('pwa_guide.dismiss')),
      h('button.primary-button', { autofocus: true, onclick: () => dialog.close() }, t('pwa_guide.close')));
    dialog.addEventListener('close', () => dialog.remove());
    // 古いブラウザは標準のダイアログに対応していない
    if (!dialog.showModal) return;
    document.body.append(dialog);
    dialog.showModal();
  }
}

PwaGuide.STORAGE_KEY = 'hidePwaGuide';

if (typeof window !== 'undefined') window.PwaGuide = PwaGuide;
