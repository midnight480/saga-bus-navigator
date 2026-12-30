/**
 * 英語表示の抜けを見つけるテスト
 * ダイヤ改正で新しい路線・停留所・行き先が増え、英語がないと失敗する。
 * 直し方: 行き先と事業者は js/i18n/headsign-translator.js、
 *         路線名と停留所名は data/*_mapping.csv に足す。
 */
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'fs';
import JSZip from 'jszip';

const HeadsignTranslator = require('../js/i18n/headsign-translator.js');
const TranslationManager = require('../js/i18n/translation-manager.js');

const JAPANESE = /[぀-ヿ㐀-鿿々・（）【】　＆]/;

/** ダブルクォートに対応した最小限のCSV読み取り */
function parseCsv(text) {
  const rows = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean).map(line =>
    Array.from(line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g), m => (m[1] ?? m[2]).replace(/""/g, '"')));
  const [header, ...body] = rows;
  return body.map(row => Object.fromEntries(header.map((name, i) => [name, row[i]])));
}

describe('時刻表データの英語表示', () => {
  const gtfs = {};
  const mapping = name => new Map(parseCsv(fs.readFileSync(`data/${name}.csv`, 'utf8')).map(r => [r.Japanese, r.English]));

  beforeAll(async () => {
    const zip = await JSZip.loadAsync(fs.readFileSync('data/saga-current.zip'));
    await Promise.all(['agency', 'routes', 'stops', 'trips'].map(async name => {
      gtfs[name] = parseCsv(await zip.file(`${name}.txt`).async('string'));
    }));
  });

  const untranslated = (names, translate) =>
    Array.from(new Set(names)).filter(name => name && JAPANESE.test(translate(name) || name));

  it('行き先', () => {
    expect(gtfs.trips.length).toBeGreaterThan(1000);
    expect(untranslated(gtfs.trips.map(t => t.trip_headsign), HeadsignTranslator.translate)).toEqual([]);
  });

  it('違う行き先が同じ英語にならない', () => {
    const names = Array.from(new Set(gtfs.trips.map(t => t.trip_headsign).filter(Boolean)));
    expect(new Set(names.map(HeadsignTranslator.translate)).size).toBe(names.length);
  });

  it('事業者', () => {
    expect(untranslated(gtfs.agency.map(a => a.agency_name), HeadsignTranslator.operator)).toEqual([]);
  });

  it('路線名', () => {
    const names = mapping('route_names_mapping');
    expect(gtfs.routes.map(r => r.route_long_name).filter(name => !names.get(name))).toEqual([]);
  });

  it('停留所名', () => {
    const names = mapping('bus_stops_mapping');
    expect(Array.from(new Set(gtfs.stops.map(s => s.stop_name))).filter(name => !names.get(name))).toEqual([]);
    expect(Array.from(names.values()).filter(name => JAPANESE.test(name) || name.includes('々'))).toEqual([]);
  });

  it('別の停留所が同じ英語名にならない', () => {
    const byEnglish = new Map();
    mapping('bus_stops_mapping').forEach((english, japanese) =>
      byEnglish.set(english, [...(byEnglish.get(english) || []), japanese.replace(/前?(\(\d+\))?$/, '')]));
    // 「高木瀬公民館」と「高木瀬公民館前」のような「前」の有無だけの違いは同じ場所として扱う
    expect(Array.from(byEnglish).filter(([, names]) => new Set(names).size > 1)).toEqual([]);
  });

  it('行き先の地名と停留所名のつづりがそろっている', () => {
    const differs = Array.from(mapping('bus_stops_mapping')).filter(([japanese, english]) => {
      const destination = HeadsignTranslator.translate(japanese);
      return !/[（(・]/.test(japanese) && !JAPANESE.test(destination) && destination !== english;
    });
    expect(differs).toEqual([]);
  });
});

describe('HeadsignTranslator', () => {
  it.each([
    ['2　九大農学部・仏青寮前（横浜西・産学連携交流センター 経由）',
      '2 Kyudai Faculty of Agriculture, Bussei Dormitory (via Yokohama Nishi, Sangaku Renkei Center)'],
    ['【いと・しま号】前原・伊都営業所（志摩中央公園前・野北 経由）',
      '[Ito-Shima-go] Maebaru, Ito Bus Office (via Shima Central Park, Nogita)'],
    ['5快速　二見ヶ浦 方面（ざうお本店前 経由）', '5 Rapid Futamigaura area (via Zauo Honten Mae)'],
    ['51　大手口（唐津BC)（切木・熊の原 経由）', '51 Oteguchi (Karatsu BC) (via Kirigo, Kumanohara)'],
    ['大手口（唐津BC）（竹木場・見借・唐津駅（乗合タクシー） 経由）',
      'Oteguchi (Karatsu BC) (via Takekoba, Mirukashi, Karatsu Station (shared taxi))']
  ])('%s', (japanese, english) => {
    expect(HeadsignTranslator.translate(japanese)).toBe(english);
  });

  it('表にない地名だけ日本語のまま残す', () => {
    expect(HeadsignTranslator.translate('9　新しい町・佐賀空港（未知の橋 経由）')).toBe('9 新しい町, Saga Airport (via 未知の橋)');
    expect(HeadsignTranslator.operator('新しいバス会社')).toBe('新しいバス会社');
  });

  it.each(['', undefined, null])('空の行き先 %s は空文字', value => {
    expect(HeadsignTranslator.translate(value)).toBe('');
  });

  it('日本語表示では変えない', () => {
    window.HeadsignTranslator = HeadsignTranslator;
    const manager = new TranslationManager();
    manager.currentLocale = 'ja';
    expect(manager.translateHeadsign('74　小城')).toBe('74　小城');
    expect(manager.translateOperator('佐賀市交通局')).toBe('佐賀市交通局');
    manager.currentLocale = 'en';
    expect(manager.translateHeadsign('74　小城')).toBe('74 Ogi');
    expect(manager.translateOperator('佐賀市交通局')).toBe('Saga City Transportation Bureau');
  });

  it('言語を切り替えた通知の時点で、路線名と停留所名も切り替わっている', async () => {
    const manager = new TranslationManager();
    manager.isTranslationLoaded = () => true;
    const translator = () => ({ language: 'ja', setCurrentLanguage(value) { this.language = value; } });
    const stops = translator();
    const routes = translator();
    manager.setBusStopTranslator(stops);
    manager.setRouteNameTranslator(routes);
    const seen = [];
    const listener = () => seen.push([stops.language, routes.language]);
    window.addEventListener('languageChanged', listener);
    await manager.setLanguage('en');
    window.removeEventListener('languageChanged', listener);
    expect(seen).toEqual([['en', 'en']]);
  });
});
