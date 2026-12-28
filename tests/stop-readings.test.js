import { describe, it, expect } from 'vitest';
import StopGroups from '../js/stop-groups.js';
import StopReadings from '../js/stop-readings.js';
import StopPicker from '../js/stop-picker.js';

const stops = [
  { stop_id: 'p', stop_name: '佐賀駅バスセンター', location_type: '1', parent_station: '' },
  { stop_id: 'a', stop_name: '佐賀駅バスセンター 2番のりば', location_type: '0', parent_station: 'p' },
  { stop_id: 'b', stop_name: '市役所前', location_type: '0', parent_station: '' }
];
const translations = [
  { trans_id: '佐賀駅バスセンター 2番のりば', lang: 'ja-Hrkt', translation: 'さがえきばすせんたー' },
  { trans_id: '市役所前', lang: 'ja-Hrkt', translation: 'しやくしょまえ' },
  { trans_id: '市役所前', lang: 'en', translation: 'City Hall' }
];

describe('StopReadings', () => {
  it('のりばの読みがなを停留所名にまとめる', () => {
    expect(StopReadings.build(stops, translations)).toEqual({
      '佐賀駅バスセンター': 'さがえきばすせんたー', '市役所前': 'しやくしょまえ'
    });
  });

  it('ひらがなで停留所を検索でき、読み込み前は漢字だけで検索する', () => {
    const groups = new StopGroups(stops);
    expect(groups.search('しやく')).toEqual([]);
    groups.setReadings(StopReadings.build(stops, translations));
    expect(groups.search('しやく')).toEqual(['市役所前']);
    expect(groups.search('佐賀')).toEqual(['佐賀駅バスセンター']);
  });
});

describe('StopPicker.sections', () => {
  it('濁音・カタカナ・英字を行に分け、読みのない停留所を最後に置く', () => {
    const readings = { 学校前: 'がっこうまえ', 川: 'カワ', 朝日: 'あさひ', City: 'City' };
    const sections = StopPicker.sections(['不明', '学校前', '川', '朝日'], name => readings[name]);
    expect(sections).toEqual([
      { label: 'あ', names: ['朝日'] }, { label: 'か', names: ['学校前', '川'] }, { label: '', names: ['不明'] }
    ]);
    expect(StopPicker.labelOf('city')).toBe('C');
  });
});
