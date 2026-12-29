/**
 * お知らせの表示（リンク化・分類・英訳）
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';

global.window = global;
for (const file of ['url-parser', 'alert-translator', 'realtime-vehicle-controller']) {
  (0, eval)(fs.readFileSync(`js/${file}.js`, 'utf-8'));
}

const HOUR = 3600;
const now = () => Math.floor(Date.now() / 1000);
const alertData = (id, headerText, descriptionText, extra = {}) =>
  ({ id, headerText, descriptionText, activeStart: now() - HOUR, activeEnd: now() + HOUR, ...extra });
const suspended = () => alertData('1', '運休のお知らせ', '本日は運休します。詳細は https://example.com をご確認ください。');
const airport = () => alertData('2', '佐賀空港発のバス', '遅れて発車する場合があります。');

describe('お知らせの表示', () => {
  let controller, language, reply, requests;
  const cards = () => [...document.querySelectorAll('.alert-card')];
  const show = async alerts => {
    controller.realtimeDataLoader.alerts = alerts;
    controller.handleAlertsUpdate(alerts);
    await vi.advanceTimersByTimeAsync(0);
  };
  const translated = (source, header, description) =>
    ({ source: { header: source.headerText, description: source.descriptionText }, translation: { header, description } });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    document.body.innerHTML = '<div id="realtime-alerts-host"></div>';
    language = 'ja';
    requests = 0;
    reply = { translations: [
      translated(suspended(), 'Service suspended', 'No service today. See https://example.com.'),
      translated(airport(), 'Buses from Saga Airport', 'Departures may be late.')
    ] };
    vi.stubGlobal('fetch', vi.fn(async url => {
      expect(url).toBe('/api/alert-translations');
      requests += 1;
      if (reply instanceof Error) throw reply;
      return { ok: true, json: async () => reply };
    }));
    controller = new RealtimeVehicleController({}, {}, { alerts: [] }, {});
    controller.createAlertsContainer();
    controller.alertTranslator = new AlertTranslator({ getLanguage: () => language });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks(); });

  it('日本語表示では原文を出し、翻訳を問い合わせない', async () => {
    await show([suspended(), airport()]);
    expect(requests).toBe(0);
    expect(cards()).toHaveLength(2);
    expect(document.querySelector('.alert-section-cancellation .alert-header').textContent).toBe('運休のお知らせ');
    expect(document.querySelector('.alert-section-delay .alert-header').textContent).toBe('佐賀空港発のバス');
    expect(document.querySelector('.alert-description a').getAttribute('href')).toBe('https://example.com');
    expect(document.querySelector('.alert-original')).toBeNull();
  });

  it('期間外のお知らせは出さない', async () => {
    await show([alertData('3', '終わったお知らせ', '本文', { activeStart: 1, activeEnd: 2 }), airport()]);
    expect(cards()).toHaveLength(1);
  });

  it('英語表示では訳を出し、機械翻訳であることと原文を示す。運休の分類は原文で行う', async () => {
    language = 'en';
    await show([suspended(), airport()]);
    const card = document.querySelector('.alert-section-cancellation .alert-card');
    expect(card.querySelector('.alert-header').textContent).toBe('Service suspended');
    expect(card.querySelector('.alert-description-container').textContent).toContain('No service today');
    const original = card.querySelector('.alert-original');
    expect(original.querySelector('summary').textContent).toContain('機械翻訳');
    expect(original.querySelector('p').lang).toBe('ja');
    expect(original.querySelector('p').textContent).toContain('本日は運休します');
    expect(document.querySelector('.alert-section-delay .alert-header').textContent).toBe('Buses from Saga Airport');
  });

  it('訳の中のタグを要素にしない', async () => {
    language = 'en';
    reply = { translations: [translated(airport(), '<img src=x onerror=alert(1)>Late', 'Body')] };
    await show([airport()]);
    expect(document.querySelector('.alert-card img')).toBeNull();
    expect(document.querySelector('.alert-header').textContent).toContain('Late');
  });

  it('訳がそろえば問い合わせず、足りない間も1分に1回までにする', async () => {
    language = 'en';
    reply = { translations: [reply.translations[0]] };
    await show([suspended(), airport()]);
    await show([suspended(), airport()]);
    expect(requests).toBe(1);
    expect(document.querySelector('.alert-section-delay .alert-header').textContent).toBe('佐賀空港発のバス'); // 訳がなければ原文
    await vi.advanceTimersByTimeAsync(60000);
    await show([suspended(), airport()]);
    expect(requests).toBe(2);
    await vi.advanceTimersByTimeAsync(60000);
    await show([suspended()]);
    expect(requests).toBe(2);
  });

  it('問い合わせに失敗したら原文を出す', async () => {
    language = 'en';
    reply = new TypeError('Failed to fetch');
    await show([airport()]);
    expect(document.querySelector('.alert-header').textContent).toBe('佐賀空港発のバス');
    expect(document.querySelector('.alert-original')).toBeNull();
  });

  it('言語を切り替えると、受信を待たずに表示を変える', async () => {
    await show([airport()]);
    language = 'en';
    controller.onLanguageChange();
    await vi.advanceTimersByTimeAsync(0);
    expect(document.querySelector('.alert-header').textContent).toBe('Buses from Saga Airport');
    language = 'ja';
    controller.onLanguageChange();
    expect(document.querySelector('.alert-header').textContent).toBe('佐賀空港発のバス');
  });

  it('30秒ごとの更新で作り直しても、開いているお知らせと原文は閉じない', async () => {
    language = 'en';
    await show([suspended(), airport()]);
    const card = () => document.querySelector('.alert-section-delay .alert-card');
    card().querySelector('.alert-title-container').click();
    card().querySelector('.alert-original').open = true;
    await show([suspended(), airport()]);
    expect(card().querySelector('.alert-title-container').getAttribute('aria-expanded')).toBe('true');
    expect(card().querySelector('.alert-description-container').style.display).toBe('block');
    expect(card().querySelector('.alert-original').open).toBe(true);
    expect(document.querySelector('.alert-section-cancellation .alert-title-container').getAttribute('aria-expanded')).toBe('false');
  });
});
