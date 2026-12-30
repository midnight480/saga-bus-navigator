import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers';
import { expiresAt, firstWakeAt, parseReminder, type Reminder } from './reminder';
import { approach, delayMinutes, findVehicle, latestArrival, type Arrival, type Vehicle } from './trip-feed';
import { parseSubscription, publicKey, send, type Subscription } from './web-push';

interface Env {
  REMINDERS: DurableObjectNamespace<PushReminder>;
  VAPID_SUBJECT: string;
  /** P-256の秘密鍵（JWK形式のJSON）。wrangler secretで登録する */
  VAPID_PRIVATE_JWK: string;
}

const FEED_URL = 'http://opendata.sagabus.info/';
const RETRY_MS = 15_000;
const MAX_REMINDERS = 20;
const PREFIX = 'reminder:';
/** 1つ前の停留所に着く、どれだけ前に通知するか（分）。調べる間隔と、届くまでの時間を見込む */
const ALIGHT_LEAD_MINUTES = 0.5;

/** 保存する予約。途中の経過も一緒に持つ */
interface SavedReminder extends Reminder {
  /** 次に起きる時刻。まだ一度も起きていなければ、ない */
  nextAt?: number;
  /** 最後に分かった遅れ（分） */
  delay?: number | null;
  /** 降車の通知を送ろうとした結果。失敗して送り直すときに使う */
  alight?: { estimated: boolean; until: number };
}
const wakeAt = (reminder: SavedReminder) => reminder.nextAt ?? firstWakeAt(reminder);

/** 運行情報を取得する。同じ時刻の通知が重なっても配信元に負担をかけないよう、15秒は使い回す */
async function fetchFeed(name: string): Promise<Uint8Array> {
  const response = await fetch(FEED_URL + name, {
    signal: AbortSignal.timeout(5000),
    cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 15, '300-599': 0 } },
  });
  if (!response.ok) throw new Error(`${name} ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

/** 便の到着の記録と位置。取得できなくても通知は送るため、失敗したらnullにする */
async function currentStatus(tripId: string): Promise<{ arrival: Arrival | null; vehicle: Vehicle | null }> {
  try {
    const [route, vehicle] = await Promise.all([fetchFeed('route.pb'), fetchFeed('vehicle.pb')]);
    return { arrival: latestArrival(route, tripId, Date.now()), vehicle: findVehicle(vehicle, tripId) };
  } catch (error) {
    console.warn('[Push] 運行情報を取得できませんでした:', error);
    return { arrival: null, vehicle: null };
  }
}

type Result = 'done' | 'gone' | { nextAt: number };

/** 1つの端末（購読）につき1つ。予約した時刻に起きて送り、すべて送り終えたら購読の情報も消す */
export class PushReminder extends DurableObject<Env> {
  private reminders(): SavedReminder[] {
    return Array.from(this.ctx.storage.kv.list<SavedReminder>({ prefix: PREFIX }), ([, reminder]) => reminder);
  }

  /** 次に起きる時刻を決める。予約がなければ、保存した情報をすべて消す */
  private async settle(): Promise<void> {
    const times = this.reminders().map(wakeAt);
    if (times.length > 0) await this.ctx.storage.setAlarm(Math.min(...times));
    else await this.ctx.storage.deleteAll();
  }

  /** 途中の経過を保存する。運行情報を待つ間に取り消されていたら、保存せずfalseを返す */
  private update(reminder: SavedReminder): boolean {
    if (!this.ctx.storage.kv.get(PREFIX + reminder.id)) return false;
    this.ctx.storage.kv.put(PREFIX + reminder.id, reminder);
    return true;
  }

  async schedule(subscription: Subscription, reminder: Reminder): Promise<boolean> {
    if (this.reminders().filter(({ id }) => id !== reminder.id).length >= MAX_REMINDERS) return false;
    this.ctx.storage.kv.put('subscription', subscription);
    this.ctx.storage.kv.put(PREFIX + reminder.id, reminder);
    await this.settle();
    return true;
  }

  async cancel(id: string): Promise<void> {
    this.ctx.storage.kv.delete(PREFIX + id);
    await this.settle();
  }

  async alarm(): Promise<void> {
    for (const reminder of this.reminders().filter((item) => wakeAt(item) <= Date.now())) {
      const result = await (reminder.alightIndex === null ? this.board(reminder) : this.alight(reminder, reminder.alightIndex));
      if (result === 'gone') return this.ctx.storage.deleteAll();
      if (result === 'done') this.ctx.storage.kv.delete(PREFIX + reminder.id);
      else this.update({ ...reminder, nextAt: result.nextAt });
    }
    await this.settle();
  }

  /** 乗車10分前の通知 */
  private async board(reminder: SavedReminder): Promise<Result> {
    const { arrival, vehicle } = await currentStatus(reminder.tripId);
    if (!this.update(reminder)) return 'done';
    const { id, lang, route, from, to, url, departAt, dayStart, stops } = reminder;
    const delay = delayMinutes(stops, dayStart, arrival, vehicle, Date.now());
    return this.deliver({ type: 'board', id, lang, route, from, to, url, departAt, delay }, expiresAt(reminder));
  }

  /** 降車の1つ前の通知。着くまで何度か位置を調べ、着く直前に送る */
  private async alight(reminder: SavedReminder, index: number): Promise<Result> {
    if (!reminder.alight) {
      const { arrival, vehicle } = await currentStatus(reminder.tripId);
      const now = Date.now();
      const { stops, dayStart } = reminder;
      const { minutes, estimated, passed, delay } = approach(stops, index - 1, dayStart, arrival, vehicle, reminder.delay ?? null, now);
      if (passed || now > expiresAt(reminder)) return 'done';
      if (minutes > ALIGHT_LEAD_MINUTES) {
        reminder.delay = delay;
        // 近づくほど細かく調べる
        return { nextAt: now + Math.round(Math.min(120_000, Math.max(RETRY_MS, (minutes - ALIGHT_LEAD_MINUTES) * 30_000))) };
      }
      // 降りる停留所に着くころまでは、送り直す価値がある
      const ride = (stops[index][1] - stops[index - 1][1]) * 60_000;
      reminder.alight = { estimated, until: now + Math.min(300_000, Math.max(60_000, ride)) };
    }
    if (!this.update(reminder)) return 'done';
    const { id, lang, route, to, before, url, alight } = reminder;
    return this.deliver({ type: 'alight', id, lang, route, to, before, url, estimated: alight!.estimated }, alight!.until);
  }

  private async deliver(message: { id: string; [key: string]: unknown }, until: number): Promise<Result> {
    const subscription = this.ctx.storage.kv.get<Subscription>('subscription');
    if (!subscription) return 'gone';
    // 過ぎた後に届いても役に立たない
    const ttl = Math.floor((until - Date.now()) / 1000);
    if (ttl <= 0) return 'done';

    const retry = () => ({ nextAt: Date.now() + RETRY_MS });
    const host = new URL(subscription.endpoint).hostname;
    try {
      const vapid = { privateJwk: JSON.parse(this.env.VAPID_PRIVATE_JWK), subject: this.env.VAPID_SUBJECT };
      const response = await send(subscription, message, vapid, ttl);
      console.log(`[Push] ${message.type} ${host} ${response.status}`);
      if (response.ok) return 'done';
      // 端末で通知が取り消されている
      if (response.status === 404 || response.status === 410) return 'gone';
      if (response.status === 429 || response.status >= 500) return retry();
      console.error('[Push] 送信できませんでした:', response.status, (await response.text()).slice(0, 200));
      return 'done';
    } catch (error) {
      console.error(`[Push] ${host} に接続できませんでした:`, error);
      return retry();
    }
  }
}

/** Pages Functionsから呼ぶ入口 */
export default class PushService extends WorkerEntrypoint<Env> {
  async fetch(): Promise<Response> {
    return new Response('Not Found', { status: 404 });
  }

  async publicKey(): Promise<string> {
    return publicKey(JSON.parse(this.env.VAPID_PRIVATE_JWK));
  }

  /** 予約できたらtrue。内容が正しくない場合や、時刻を過ぎている場合はfalse */
  async schedule(subscriptionValue: unknown, reminderValue: unknown): Promise<boolean> {
    const subscription = parseSubscription(subscriptionValue);
    const reminder = parseReminder(reminderValue);
    if (!subscription || !reminder) return false;
    return this.env.REMINDERS.getByName(subscription.endpoint).schedule(subscription, reminder);
  }

  async cancel(subscriptionValue: unknown, id: unknown): Promise<boolean> {
    const subscription = parseSubscription(subscriptionValue);
    if (!subscription || typeof id !== 'string') return false;
    await this.env.REMINDERS.getByName(subscription.endpoint).cancel(id);
    return true;
  }
}
