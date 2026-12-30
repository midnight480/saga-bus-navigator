/**
 * 運行情報バナーに翻訳キーがそのまま表示されないことのテスト
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';

const load = file => (0, eval)(fs.readFileSync(path.join(__dirname, '../js', file), 'utf-8'));
const translations = locale =>
  JSON.parse(fs.readFileSync(path.join(__dirname, `../js/translations/${locale}.json`), 'utf-8'));

describe('運行情報バナー', () => {
  let view;
  let dictionary;

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = `
      <a id="alert-banner" hidden></a><select id="live-route"></select><button id="live-favorites"></button><button id="live-stops"></button>
      <div id="realtime-alerts-host"><div class="alert-card"></div><div class="alert-card"></div></div>`;
    dictionary = null;
    window.uiController = {
      translationManager: { translate: key => (dictionary ? dictionary.live[key.split('.')[1]] : key) }
    };
    load('view-utils.js');
    load('trip-reminder.js');
    load('live-view.js');
    // windowのリスナーはテスト後も残るため、描画は元に戻さず無効にしておく（クラスは毎回読み込み直す）
    window.LiveView.prototype.render = () => {};
    view = new window.LiveView({ dataLoader: { trips: [], gtfsStops: [] } });
  });

  afterEach(() => {
    vi.useRealTimers();
    delete window.uiController;
  });

  it('翻訳データの読み込み前でもキー名を表示しない', () => {
    view.renderAlertBanner();
    expect(view.banner.hidden).toBe(false);
    expect(view.banner.textContent).toBe('運行情報が2件あります');
  });

  it('翻訳データの読み込み後・言語の切り替え後に描き直す', () => {
    view.renderAlertBanner();
    dictionary = translations('en');
    window.dispatchEvent(new CustomEvent('languageChanged'));
    expect(view.banner.textContent).toBe(dictionary.live.alerts.replace('{{count}}', '2'));
    expect(view.banner.textContent).not.toContain('live.alerts');
  });

  it('運行情報がなければ表示しない', () => {
    document.getElementById('realtime-alerts-host').replaceChildren();
    window.dispatchEvent(new CustomEvent('languageChanged'));
    expect(view.banner.hidden).toBe(true);
  });
});
