import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import ja from '../js/translations/ja.json';
import '../js/view-utils.js';
import '../js/pwa-guide.js';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36';
const PC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36';

describe('PwaGuide', () => {
  let standalone;
  let stored;
  const guide = () => document.querySelector('.pwa-guide');
  const open = userAgent => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
    window.PwaGuide.start();
  };

  beforeEach(() => {
    document.body.innerHTML = '';
    standalone = false;
    stored = {};
    vi.stubGlobal('localStorage', { getItem: key => stored[key] ?? null, setItem: (key, value) => { stored[key] = value; } });
    window.matchMedia = () => ({ matches: standalone });
    window.uiController = {
      translationManager: { translate: key => key.split('.').reduce((node, name) => node[name], ja) }
    };
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
    HTMLDialogElement.prototype.close = function () { this.dispatchEvent(new Event('close')); };
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete window.uiController;
  });

  it.each([['iPhone', IPHONE, '共有ボタン'], ['Android', ANDROID, 'メニュー']])('%sで、その端末の手順とPWAの説明へのリンクを出す', (_, userAgent, step) => {
    open(userAgent);
    expect(guide().textContent).toContain(step);
    expect(guide().querySelector('a').href).toBe('https://developer.mozilla.org/ja/docs/Web/Progressive_web_apps');
    expect(guide().textContent).not.toContain('[');
  });

  it('「くわしい手順を見る」で、案内を閉じてヘルプの手順を開く', () => {
    window.footerPages = { openInstallHelp: vi.fn() };
    open(ANDROID);
    guide().querySelector('.text-button').click();
    expect(guide()).toBeNull();
    expect(window.footerPages.openInstallHelp).toHaveBeenCalledOnce();
    delete window.footerPages;
  });

  it('パソコンと、ホーム画面から開いたときは出さない', () => {
    open(PC);
    standalone = true;
    open(IPHONE);
    expect(guide()).toBeNull();
  });

  it('翻訳を読み込めなかったときは出さない', () => {
    window.uiController.translationManager.translate = key => key;
    open(ANDROID);
    expect(guide()).toBeNull();
  });

  it('チェックを付けて閉じると、次から出さない', () => {
    open(ANDROID);
    guide().querySelector('input').click();
    guide().querySelector('.primary-button').click();
    expect(guide()).toBeNull();
    open(ANDROID);
    expect(guide()).toBeNull();
  });

  it('チェックを付けずに閉じると、次も出す', () => {
    open(ANDROID);
    guide().querySelector('.primary-button').click();
    expect(guide()).toBeNull();
    open(ANDROID);
    expect(guide()).not.toBeNull();
  });

  it('Safariの警告が出ている間は待ち、閉じたら出す', () => {
    document.body.innerHTML = '<div class="safari-warning-overlay"></div>';
    open(IPHONE);
    expect(guide()).toBeNull();
    window.dispatchEvent(new Event('safariWarningClosed'));
    expect(guide()).not.toBeNull();
  });
});
