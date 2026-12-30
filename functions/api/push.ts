/**
 * プッシュ通知の予約（送信はpush-worker/のWorkerが行う）
 * GET     購読に使う公開鍵を返す
 * POST    { subscription, reminder } 乗車10分前、または降車の1つ前の通知を予約する（reminderはpush-worker/src/reminder.ts）
 * DELETE  { subscription, id } 予約を取り消す
 *
 * 他のサイトからは使わせないため、CORSヘッダーは付けない。
 */

interface PushService {
  publicKey(): Promise<string>;
  schedule(subscription: unknown, reminder: unknown): Promise<boolean>;
  cancel(subscription: unknown, id: unknown): Promise<boolean>;
}

interface Env {
  PUSH: PushService;
}

const MAX_BODY_LENGTH = 32768;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
const fail = (status: number, code: string, error: string) => json({ error, code }, status);

async function readBody(request: Request): Promise<any> {
  const text = await request.text();
  if (text.length > MAX_BODY_LENGTH) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function handle(request: Request, push: PushService): Promise<Response> {
  try {
    if (request.method === 'GET') return json({ publicKey: await push.publicKey() });
    if (request.method !== 'POST' && request.method !== 'DELETE') {
      return fail(405, 'METHOD_NOT_ALLOWED', '対応していないメソッドです');
    }
    const body = await readBody(request);
    if (request.method === 'DELETE') {
      if (await push.cancel(body?.subscription, body?.id)) return json({ canceled: true });
    } else if (await push.schedule(body?.subscription, body?.reminder)) {
      return json({ scheduled: true }, 201);
    }
    return fail(400, 'INVALID_PUSH', '通知の指定が正しくありません');
  } catch (error) {
    console.error('[Push Error]', error);
    return fail(500, 'INTERNAL_ERROR', 'サーバーでエラーが発生しました');
  }
}

export const onRequest: PagesFunction<Env> = async ({ request, env }) =>
  (await handle(request as unknown as Request, env.PUSH)) as any;
