/**
 * Web Push の送信（RFC 8291 の暗号化と、RFC 8292 の VAPID 署名）
 */

export interface Subscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** 送信元を示す鍵。PushのJWK（P-256の秘密鍵） */
export interface Vapid {
  privateJwk: JsonWebKey;
  subject: string;
}

/** ブラウザが使う通知サービス。ほかの宛先へのリクエストに悪用されないよう、ここに限る */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^([a-z0-9-]+\.)*push\.apple\.com$/,
  /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)*notify\.windows\.com$/,
];

const RECORD_SIZE = 4096;
const encoder = new TextEncoder();

export function decodeBase64Url(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
}

export function encodeBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

/** 必要な項目だけを取り出す。形式や宛先が正しくなければnull */
export function parseSubscription(value: any): Subscription | null {
  const { endpoint, keys } = value ?? {};
  if (typeof endpoint !== 'string' || endpoint.length > 2048) return null;
  if (typeof keys?.p256dh !== 'string' || typeof keys?.auth !== 'string') return null;
  try {
    const url = new URL(endpoint);
    if (url.protocol !== 'https:' || url.port || url.username || !PUSH_HOSTS.some((host) => host.test(url.hostname))) return null;
    const key = decodeBase64Url(keys.p256dh);
    if (key.length !== 65 || key[0] !== 4 || decodeBase64Url(keys.auth).length !== 16) return null;
  } catch {
    return null;
  }
  return { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

async function hkdf(salt: Uint8Array<ArrayBuffer>, secret: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

/** 購読したブラウザだけが読めるように暗号化する。saltとlocalはテストで固定するとき以外は渡さない */
export async function encrypt(
  text: string,
  keys: Subscription['keys'],
  salt = crypto.getRandomValues(new Uint8Array(16)),
  local?: CryptoKeyPair
): Promise<Uint8Array<ArrayBuffer>> {
  const curve = { name: 'ECDH', namedCurve: 'P-256' };
  const pair = local ?? ((await crypto.subtle.generateKey(curve, true, ['deriveBits'])) as CryptoKeyPair);
  const remoteRaw = decodeBase64Url(keys.p256dh);
  const localRaw = new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer);
  const remote = await crypto.subtle.importKey('raw', remoteRaw, curve, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: remote } as any, pair.privateKey, 256));

  const secret = await hkdf(decodeBase64Url(keys.auth), shared, concat(encoder.encode('WebPush: info\0'), remoteRaw, localRaw), 32);
  const contentKey = await hkdf(salt, secret, concat(encoder.encode('Content-Encoding: aes128gcm\0')), 16);
  const nonce = await hkdf(salt, secret, concat(encoder.encode('Content-Encoding: nonce\0')), 12);
  const aes = await crypto.subtle.importKey('raw', contentKey, 'AES-GCM', false, ['encrypt']);
  // 末尾の2は、最後の区切りであることを示す
  const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(encoder.encode(text), new Uint8Array([2])));

  const header = new Uint8Array(21);
  header.set(salt);
  new DataView(header.buffer).setUint32(16, RECORD_SIZE);
  header[20] = localRaw.length;
  return concat(header, localRaw, new Uint8Array(body));
}

/** ブラウザが購読するときに使う公開鍵 */
export function publicKey({ x, y }: JsonWebKey): string {
  return encodeBase64Url(concat(new Uint8Array([4]), decodeBase64Url(x!), decodeBase64Url(y!)));
}

export async function authorization(endpoint: string, { privateJwk, subject }: Vapid, now = Date.now()): Promise<string> {
  const part = (value: unknown) => encodeBase64Url(encoder.encode(JSON.stringify(value)));
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject };
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part(claims)}`;
  const { kty, crv, x, y, d } = privateJwk;
  const key = await crypto.subtle.importKey('jwk', { kty, crv, x, y, d }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, encoder.encode(unsigned));
  return `vapid t=${unsigned}.${encodeBase64Url(new Uint8Array(signature))}, k=${publicKey(privateJwk)}`;
}

/** 送信する。ttlは、端末が圏外などのときに通知サービスが預かる秒数 */
export async function send(subscription: Subscription, payload: unknown, vapid: Vapid, ttl: number): Promise<Response> {
  return fetch(subscription.endpoint, {
    method: 'POST',
    redirect: 'manual',
    headers: {
      Authorization: await authorization(subscription.endpoint, vapid),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(ttl),
      Urgency: 'high',
    },
    body: await encrypt(JSON.stringify(payload), subscription.keys),
  });
}
