/**
 * お気に入りのバックアップ
 * POST /api/favorites   新しく作り、復元キーを返す
 * GET / PUT / DELETE    Authorization: Bearer <復元キー> で読み書き・削除する
 *
 * 復元キーを知っている人だけが読み書きできる。キーは推測できない乱数で、サーバーにはハッシュだけを保存する。
 * 他のサイトからは使わせないため、CORSヘッダーは付けない。
 */

interface Env {
  FAVORITES_DB: D1Database;
}

interface Favorites {
  routes: string[];
  trips: { from: string; to: string }[];
}

interface Row {
  data: string;
  version: number;
  used_day: string;
}

const MAX_BODY_BYTES = 32 * 1024;
const MAX_ITEMS = 100;
const MAX_NAME_LENGTH = 100;
/** この日数使われなかったバックアップは削除する */
const KEEP_DAYS = 400;
/** 読むたびに書き込まないよう、最後に使われた日はこの日数ごとに更新する */
const TOUCH_DAYS = 30;

const day = (offset = 0) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

const fail = (status: number, code: string, error: string) => json({ error, code }, status);
const notFound = () => fail(404, 'BACKUP_NOT_FOUND', 'バックアップが見つかりません');
const invalid = () => fail(400, 'INVALID_FAVORITES', 'お気に入りの形式が正しくありません');

const isName = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= MAX_NAME_LENGTH;

/** 必要な項目だけを取り出す。形式が違えばnull */
function parseFavorites(value: any): Favorites | null {
  if (!value || !Array.isArray(value.routes) || !Array.isArray(value.trips)) return null;
  if (value.routes.length > MAX_ITEMS || value.trips.length > MAX_ITEMS) return null;
  if (!value.routes.every(isName)) return null;
  if (!value.trips.every((trip: any) => trip && isName(trip.from) && isName(trip.to))) return null;
  return { routes: value.routes, trips: value.trips.map(({ from, to }: any) => ({ from, to })) };
}

async function readBody(request: Request): Promise<any> {
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function createKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hashKey(key: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** リクエストの復元キーに対応するID。キーの形をしていなければnull */
async function backupId(request: Request): Promise<string | null> {
  const match = /^Bearer ([A-Za-z0-9_-]{22})$/.exec(request.headers.get('Authorization') ?? '');
  return match ? hashKey(match[1]) : null;
}

const find = (db: D1Database, id: string) =>
  db.prepare('SELECT data, version, used_day FROM favorites_backup WHERE id = ?').bind(id).first<Row>();

const toBody = (row: Row) => ({ favorites: JSON.parse(row.data), version: row.version });

async function create(request: Request, db: D1Database): Promise<Response> {
  const favorites = parseFavorites((await readBody(request))?.favorites);
  if (!favorites) return invalid();
  const key = createKey();
  await db.batch([
    db.prepare('DELETE FROM favorites_backup WHERE used_day < ?').bind(day(-KEEP_DAYS)),
    db.prepare('INSERT INTO favorites_backup (id, data, version, used_day) VALUES (?, ?, 1, ?)')
      .bind(await hashKey(key), JSON.stringify(favorites), day()),
  ]);
  return json({ key, version: 1 }, 201);
}

async function read(db: D1Database, id: string): Promise<Response> {
  const row = await find(db, id);
  if (!row) return notFound();
  if (row.used_day < day(-TOUCH_DAYS)) {
    await db.prepare('UPDATE favorites_backup SET used_day = ? WHERE id = ?').bind(day(), id).run();
  }
  return json(toBody(row));
}

/** 読んだときのversionから変わっていなければ保存する。別の端末が先に変えていれば、409で今の内容を返す */
async function update(request: Request, db: D1Database, id: string): Promise<Response> {
  const body = await readBody(request);
  const favorites = parseFavorites(body?.favorites);
  if (!favorites || !Number.isInteger(body.version)) return invalid();
  const result = await db
    .prepare('UPDATE favorites_backup SET data = ?, version = version + 1, used_day = ? WHERE id = ? AND version = ?')
    .bind(JSON.stringify(favorites), day(), id, body.version)
    .run();
  if (result.meta.changes > 0) return json({ version: body.version + 1 });
  const row = await find(db, id);
  return row ? json({ ...toBody(row), code: 'CONFLICT' }, 409) : notFound();
}

export const onRequest: PagesFunction<Env> = async (context) => {
  const request = context.request as unknown as Request;
  const db = context.env.FAVORITES_DB;
  try {
    if (request.method === 'POST') return (await create(request, db)) as any;
    if (!['GET', 'PUT', 'DELETE'].includes(request.method)) {
      return fail(405, 'METHOD_NOT_ALLOWED', '対応していないメソッドです') as any;
    }
    const id = await backupId(request);
    if (!id) return notFound() as any;
    if (request.method === 'GET') return (await read(db, id)) as any;
    if (request.method === 'PUT') return (await update(request, db, id)) as any;
    await db.prepare('DELETE FROM favorites_backup WHERE id = ?').bind(id).run();
    return json({ deleted: true }) as any;
  } catch (error) {
    console.error('[Favorites Backup Error]', error);
    return fail(500, 'INTERNAL_ERROR', 'サーバーでエラーが発生しました') as any;
  }
};
