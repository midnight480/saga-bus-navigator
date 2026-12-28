/**
 * StopReadings - 停留所名の読みがな
 * GTFSのtranslations.txt（ja-Hrkt）から、停留所名（親停留所）ごとの読みがなを作る。
 * 五十音順の一覧と、ひらがなでの検索に使う。
 */
const StopReadings = {
  PROCESSED_PATH: 'data/processed/stop_readings.json',

  /**
   * @param {Array<Object>} stops - stops.txtの行
   * @param {Array<Object>} translations - translations.txtの行
   * @returns {Object<string, string>} 停留所名 -> 読みがな
   */
  build(stops, translations) {
    const kana = new Map();
    translations.forEach(row => {
      if (row.lang === 'ja-Hrkt' && row.translation) kana.set(row.trans_id, row.translation);
    });
    const parentNames = new Map();
    stops.forEach(stop => {
      if (stop.location_type === '1') parentNames.set(stop.stop_id, stop.stop_name);
    });
    const readings = {};
    stops.forEach(stop => {
      if (stop.location_type === '1') return;
      const name = parentNames.get(stop.parent_station) || stop.stop_name;
      const reading = kana.get(name) || kana.get(stop.stop_name);
      if (reading && !readings[name]) readings[name] = reading;
    });
    return readings;
  },

  /** 読み込めない場合は空を返す（漢字の検索はそのまま使える） */
  async load(dataLoader) {
    try {
      const response = await fetch(StopReadings.PROCESSED_PATH);
      if (response.ok) return await response.json();
    } catch (error) {
      // 前処理済みデータがない環境では、下でZIPから読み込む
    }
    try {
      const zip = await dataLoader.loadGTFSZip(await dataLoader.findGTFSZipFile());
      const text = await dataLoader.extractGTFSFile(zip, 'translations.txt');
      return StopReadings.build(dataLoader.gtfsStops, GTFSParser.parse(text));
    } catch (error) {
      console.warn('[StopReadings] 読みがなを読み込めませんでした:', error);
      return {};
    }
  }
};

if (typeof window !== 'undefined') window.StopReadings = StopReadings;
if (typeof module !== 'undefined' && module.exports) module.exports = StopReadings;
