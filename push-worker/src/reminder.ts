import type { Stop } from './trip-feed';

/** 予約の内容。文章は受け取った端末（sw.js）で作るため、材料だけを持つ */
export interface Reminder {
  id: string;
  /** 降車の通知では、降りる停留所の位置（stopsの添字）。乗車の通知ではnull */
  alightIndex: number | null;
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
  /** 降車の通知では、降りる停留所の1つ前の名前。乗車の通知では空 */
  before: string;
  url: string;
}

export const BOARD_LEAD_MS = 10 * 60 * 1000;
const MAX_AHEAD_MS = 36 * 60 * 60 * 1000;
const MAX_STOPS = 200;
/** 降車の1つ前に着く予定の、どれだけ前から位置を調べ始めるか */
const WATCH_LEAD_MS = 10 * 60 * 1000;
/** 降りる予定の時刻をこれだけ過ぎたら、位置を調べるのをやめる */
const MAX_DELAY_MS = 2 * 60 * 60 * 1000;

/** その停留所に着く時刻（時刻表） */
export const arrivesAt = ({ dayStart, stops }: Pick<Reminder, 'dayStart' | 'stops'>, index: number) => dayStart + stops[index][1] * 60000;

/** 最初に起きる時刻。乗車は通知する時刻、降車は位置を調べ始める時刻 */
export function firstWakeAt(reminder: Reminder): number {
  const { alightIndex, departAt } = reminder;
  if (alightIndex === null) return departAt - BOARD_LEAD_MS;
  return Math.max(departAt, arrivesAt(reminder, alightIndex - 1) - WATCH_LEAD_MS);
}

/** 通知しても役に立たなくなる時刻 */
export function expiresAt(reminder: Reminder): number {
  const { alightIndex, departAt } = reminder;
  return alightIndex === null ? departAt : arrivesAt(reminder, alightIndex) + MAX_DELAY_MS;
}

const isText = (value: unknown, max = 200): value is string => typeof value === 'string' && value.length > 0 && value.length <= max;

/** 必要な項目だけを取り出す。正しくない場合や、通知する時刻を過ぎている場合はnull */
export function parseReminder(value: any, now = Date.now()): Reminder | null {
  const { id, tripId, departAt, dayStart, stops, lang, route, from, to, url, alightIndex = null, before = '' } = value ?? {};
  if (![id, tripId, route, from].every((text) => isText(text)) || !(to === '' || isText(to))) return null;
  // 通知を押したときに開くのは、このサイトの追跡画面だけ
  if (!isText(url, 2000) || !url.startsWith('/#/live?')) return null;
  if (lang !== 'ja' && lang !== 'en') return null;
  if (!Number.isSafeInteger(departAt) || !Number.isSafeInteger(dayStart)) return null;
  if (departAt > now + MAX_AHEAD_MS) return null;
  if (!Array.isArray(stops) || stops.length < 2 || stops.length > MAX_STOPS) return null;
  if (!stops.every((stop) => Array.isArray(stop) && stop.length === 4 && stop.every(Number.isFinite))) return null;
  const reminder: Reminder = { id, alightIndex, tripId, departAt, dayStart, stops: stops as Stop[], lang, route, from, to, before, url };
  if (alightIndex === null) return before === '' && firstWakeAt(reminder) > now ? reminder : null;
  if (!Number.isInteger(alightIndex) || alightIndex < 1 || alightIndex >= stops.length || !isText(to) || !isText(before)) return null;
  return expiresAt(reminder) > now && arrivesAt(reminder, alightIndex) <= now + MAX_AHEAD_MS ? reminder : null;
}
