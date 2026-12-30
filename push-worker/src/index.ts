import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers';
import { BOARD_LEAD_MS, parseReminder, type Reminder } from './reminder';
import { delayMinutes, findVehicle, latestArrival } from './trip-feed';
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

/** 運行情報を取得する。同じ時刻の通知が重なっても配信元に負担をかけないよう、30秒は使い回す */
async function fetchFeed(name: string): Promise<Uint8Array> {
  const response = await fetch(FEED_URL + name, {
    signal: AbortSignal.timeout(5000),
    cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 30, '300-599': 0 } },
  });
  if (!response.ok) throw new Error(`${name} ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

/** 遅れ（分）。取得できなくても通知は送るため、失敗したらnullにする */
async function currentDelay({ tripId, stops, dayStart }: Reminder): Promise<number | null> {
  try {
    const [route, vehicle] = await Promise.all([fetchFeed('route.pb'), fetchFeed('vehicle.pb')]);
    const now = Date.now();
    return delayMinutes(stops, dayStart, latestArrival(route, tripId, now), findVehicle(vehicle, tripId), now);
  } catch (error) {
    console.warn('[Push] 運行情報を取得できませんでした:', error);
    return null;
  }
}

/** 1つの端末（購読）につき1つ。予約した時刻に起きて送り、すべて送り終えたら購読の情報も消す */
export class PushReminder extends DurableObject<Env> {
  private reminders(): Reminder[] {
    return Array.from(this.ctx.storage.kv.list<Reminder>({ prefix: PREFIX }), ([, reminder]) => reminder);
  }

  /** 次に起きる時刻を決める。予約がなければ、保存した情報をすべて消す */
  private async settle(retryAt = 0): Promise<void> {
    const times = this.reminders().map(({ departAt }) => Math.max(departAt - BOARD_LEAD_MS, retryAt));
    if (times.length > 0) await this.ctx.storage.setAlarm(Math.min(...times));
    else await this.ctx.storage.deleteAll();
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
    const due = this.reminders().filter(({ departAt }) => departAt - BOARD_LEAD_MS <= Date.now());
    let retryAt = 0;
    for (const reminder of due) {
      const result = await this.deliver(reminder);
      if (result === 'gone') return this.ctx.storage.deleteAll();
      if (result === 'retry') retryAt = Date.now() + RETRY_MS;
      else this.ctx.storage.kv.delete(PREFIX + reminder.id);
    }
    await this.settle(retryAt);
  }

  private async deliver(reminder: Reminder): Promise<'done' | 'retry' | 'gone'> {
    const subscription = this.ctx.storage.kv.get<Subscription>('subscription');
    if (!subscription) return 'gone';
    const delay = await currentDelay(reminder);
    // 運行情報を待つ間に取り消された
    if (!this.ctx.storage.kv.get(PREFIX + reminder.id)) return 'done';
    // 出発した後に届いても役に立たない
    const ttl = Math.floor((reminder.departAt - Date.now()) / 1000);
    if (ttl <= 0) return 'done';

    const { id, lang, route, from, to, url, departAt } = reminder;
    const host = new URL(subscription.endpoint).hostname;
    try {
      const vapid = { privateJwk: JSON.parse(this.env.VAPID_PRIVATE_JWK), subject: this.env.VAPID_SUBJECT };
      const response = await send(subscription, { type: 'board', id, lang, route, from, to, url, departAt, delay }, vapid, ttl);
      console.log(`[Push] ${host} ${response.status}`);
      if (response.ok) return 'done';
      // 端末で通知が取り消されている
      if (response.status === 404 || response.status === 410) return 'gone';
      if (response.status === 429 || response.status >= 500) return 'retry';
      console.error('[Push] 送信できませんでした:', response.status, (await response.text()).slice(0, 200));
      return 'done';
    } catch (error) {
      console.error(`[Push] ${host} に接続できませんでした:`, error);
      return 'retry';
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
