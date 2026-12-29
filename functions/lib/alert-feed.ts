/**
 * GTFS-Realtimeのalert.pbから、お知らせの文章だけを取り出す
 * 必要な項目が少ないため、protobufのライブラリを使わずに読む
 */

export interface AlertText {
  header: string;
  description: string;
}

/** gtfs-realtime.protoの項目番号 */
const FEED_ENTITY = 2;
const ENTITY_ALERT = 5;
const ALERT_HEADER = 10;
const ALERT_DESCRIPTION = 11;
const TRANSLATED_STRING_TRANSLATION = 1;
const TRANSLATION_TEXT = 1;
const TRANSLATION_LANGUAGE = 2;

/** 指定した番号の、長さ付きの項目（文字列や入れ子）をすべて取り出す */
function readFields(bytes: Uint8Array, wanted: number): Uint8Array[] {
  const found: Uint8Array[] = [];
  let position = 0;
  const varint = () => {
    let value = 0;
    for (let shift = 0; shift < 70; shift += 7) {
      if (position >= bytes.length) throw new Error('protobufが途中で切れています');
      const byte = bytes[position++];
      value += (byte & 0x7f) * 2 ** shift;
      if (byte < 0x80) return value;
    }
    throw new Error('protobufの数値が長すぎます');
  };
  while (position < bytes.length) {
    const tag = varint();
    const wireType = tag % 8;
    if (wireType === 0) varint();
    else if (wireType === 1) position += 8;
    else if (wireType === 5) position += 4;
    else if (wireType === 2) {
      const end = varint() + position;
      if (end > bytes.length) throw new Error('protobufが途中で切れています');
      if (Math.floor(tag / 8) === wanted) found.push(bytes.subarray(position, end));
      position = end;
    } else throw new Error(`protobufの形式が不明です: ${wireType}`);
  }
  return found;
}

const decode = (bytes?: Uint8Array) => (bytes ? new TextDecoder().decode(bytes) : '');

/** 画面側（RealtimeDataLoader.extractTranslatedText）と同じく、日本語、なければ最初の文章を選ぶ */
function readText(alert: Uint8Array, field: number): string {
  const translations = readFields(alert, field)
    .slice(-1)
    .flatMap((value) => readFields(value, TRANSLATED_STRING_TRANSLATION))
    .map((value) => ({
      text: decode(readFields(value, TRANSLATION_TEXT).at(-1)),
      language: decode(readFields(value, TRANSLATION_LANGUAGE).at(-1)),
    }));
  return (translations.find(({ text, language }) => language === 'ja' && text) ?? translations[0])?.text ?? '';
}

export function readAlertTexts(feed: Uint8Array): AlertText[] {
  return readFields(feed, FEED_ENTITY)
    .flatMap((entity) => readFields(entity, ENTITY_ALERT))
    .map((alert) => ({ header: readText(alert, ALERT_HEADER), description: readText(alert, ALERT_DESCRIPTION) }))
    .filter(({ header, description }) => header.trim() || description.trim());
}
