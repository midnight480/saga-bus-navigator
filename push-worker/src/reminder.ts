import type { Stop } from './trip-feed';

/** 予約の内容。文章は受け取った端末（sw.js）で作るため、材料だけを持つ */
export interface Reminder {
  id: string;
  tripId: string;
  /** 乗車する停留所を、時刻表で出発する時刻（ミリ秒） */
  departAt: number;
  /** 運行日の0時（ミリ秒）。stopsの分は、ここから数える */
  dayStart: number;
  stops: Stop[];
  lang: 'ja' | 'en';
  route: string;
  from: string;
  to: string;
  url: string;
}

export const BOARD_LEAD_MS = 10 * 60 * 1000;
const MAX_AHEAD_MS = 36 * 60 * 60 * 1000;
const MAX_STOPS = 200;

const isText = (value: unknown, max = 200): value is string => typeof value === 'string' && value.length > 0 && value.length <= max;

/** 必要な項目だけを取り出す。正しくない場合や、通知する時刻を過ぎている場合はnull */
export function parseReminder(value: any, now = Date.now()): Reminder | null {
  const { id, tripId, departAt, dayStart, stops, lang, route, from, to, url } = value ?? {};
  if (![id, tripId, route, from].every((text) => isText(text)) || !(to === '' || isText(to))) return null;
  // 通知を押したときに開くのは、このサイトの追跡画面だけ
  if (!isText(url, 2000) || !url.startsWith('/#/live?')) return null;
  if (lang !== 'ja' && lang !== 'en') return null;
  if (!Number.isSafeInteger(departAt) || !Number.isSafeInteger(dayStart)) return null;
  if (departAt - BOARD_LEAD_MS <= now || departAt > now + MAX_AHEAD_MS) return null;
  if (!Array.isArray(stops) || stops.length < 2 || stops.length > MAX_STOPS) return null;
  if (!stops.every((stop) => Array.isArray(stop) && stop.length === 4 && stop.every(Number.isFinite))) return null;
  return { id, tripId, departAt, dayStart, stops: stops as Stop[], lang, route, from, to, url };
}
