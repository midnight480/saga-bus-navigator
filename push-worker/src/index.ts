import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers';
import { parseSubscription, publicKey, send, type Subscription } from './web-push';

interface Env {
  REMINDERS: DurableObjectNamespace<PushReminder>;
  VAPID_SUBJECT: string;
  /** P-256の秘密鍵（JWK形式のJSON）。wrangler secretで登録する */
  VAPID_PRIVATE_JWK: string;
}

interface Reminder {
  subscription: Subscription;
  sendAt: number;
}

/** 予定からこの秒数を過ぎたら、届いても役に立たないので送らない */
const EXPIRES_SECONDS = 120;
const MAX_DELAY_SECONDS = 600;

/** 1つの端末（購読）につき1つ。予約した時刻に起きて送り、送り終えたら購読の情報を消す */
export class PushReminder extends DurableObject<Env> {
  async schedule(subscription: Subscription, sendAt: number): Promise<void> {
    this.ctx.storage.kv.put<Reminder>('reminder', { subscription, sendAt });
    await this.ctx.storage.setAlarm(sendAt);
  }

  async cancel(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }

  async alarm(): Promise<void> {
    const reminder = this.ctx.storage.kv.get<Reminder>('reminder');
    if (!reminder) return;
    const { subscription, sendAt } = reminder;
    const remaining = Math.ceil((sendAt - Date.now()) / 1000) + EXPIRES_SECONDS;
    if (remaining > 0) {
      const vapid = { privateJwk: JSON.parse(this.env.VAPID_PRIVATE_JWK), subject: this.env.VAPID_SUBJECT };
      const response = await send(subscription, { type: 'test', sendAt, sentAt: Date.now() }, vapid, remaining);
      const host = new URL(subscription.endpoint).hostname;
      console.log(`[Push] ${host} ${response.status}`);
      // 一時的な失敗は、例外にしてアラームの再試行に任せる
      if (response.status === 429 || response.status >= 500) throw new Error(`[Push] ${host} ${response.status}`);
      if (!response.ok) console.error('[Push] 送信できませんでした:', response.status, (await response.text()).slice(0, 200));
    }
    // 送信中に新しい予約が入っていたら消さない
    if (this.ctx.storage.kv.get<Reminder>('reminder')?.sendAt === sendAt) await this.ctx.storage.deleteAll();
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

  /** 予約した時刻（ミリ秒）を返す。内容が正しくなければnull */
  async scheduleTest(value: unknown, delaySeconds: unknown): Promise<number | null> {
    const subscription = parseSubscription(value);
    if (!subscription || !Number.isInteger(delaySeconds)) return null;
    const delay = delaySeconds as number;
    if (delay < 0 || delay > MAX_DELAY_SECONDS) return null;
    const sendAt = Date.now() + delay * 1000;
    await this.env.REMINDERS.getByName(subscription.endpoint).schedule(subscription, sendAt);
    return sendAt;
  }

  async cancel(value: unknown): Promise<boolean> {
    const subscription = parseSubscription(value);
    if (!subscription) return false;
    await this.env.REMINDERS.getByName(subscription.endpoint).cancel();
    return true;
  }
}
