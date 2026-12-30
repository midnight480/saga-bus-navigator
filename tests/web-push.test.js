// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { authorization, decodeBase64Url, encodeBase64Url, encrypt, parseSubscription, publicKey } from '../push-worker/src/web-push';
import { handle } from '../functions/api/push';

// RFC 8291 付録Aの例
const RFC = {
  text: 'When I grow up, I want to be a watermelon',
  p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  localPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  localPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  body: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN'
};
const keys = { p256dh: RFC.p256dh, auth: RFC.auth };
const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys };

describe('Web Pushの送信', () => {
  it('RFC 8291の例と同じ暗号文になる', async () => {
    const point = decodeBase64Url(RFC.localPublic);
    const jwk = { kty: 'EC', crv: 'P-256', x: encodeBase64Url(point.slice(1, 33)), y: encodeBase64Url(point.slice(33)) };
    const curve = { name: 'ECDH', namedCurve: 'P-256' };
    const local = {
      publicKey: await crypto.subtle.importKey('jwk', jwk, curve, true, []),
      privateKey: await crypto.subtle.importKey('jwk', { ...jwk, d: RFC.localPrivate }, curve, true, ['deriveBits'])
    };
    expect(encodeBase64Url(await encrypt(RFC.text, keys, decodeBase64Url(RFC.salt), local))).toBe(RFC.body);
  });

  it('送信元の署名を、公開鍵で確かめられる', async () => {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
    const now = Date.UTC(2026, 11, 30);
    const header = await authorization('https://web.push.apple.com/abc', { privateJwk, subject: 'https://example.com' }, now);
    const [, head, claims, signature, key] = header.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/);
    expect(key).toBe(publicKey(privateJwk));
    expect(JSON.parse(atob(claims))).toEqual({ aud: 'https://web.push.apple.com', exp: now / 1000 + 43200, sub: 'https://example.com' });
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, decodeBase64Url(signature),
      new TextEncoder().encode(`${head}.${claims}`))).toBe(true);
  });

  it('通知サービス以外の宛先と、正しくない鍵を断る', () => {
    expect(parseSubscription({ ...subscription, extra: 1 })).toEqual(subscription);
    expect(parseSubscription({ ...subscription, endpoint: 'https://web.push.apple.com/abc' })).not.toBeNull();
    ['http://fcm.googleapis.com/a', 'https://fcm.googleapis.com.example.com/a', 'https://example.com/?fcm.googleapis.com',
      'https://evilpush.apple.com/a', 'https://fcm.googleapis.com:8443/a', 'https://a@fcm.googleapis.com/a', 'abc'
    ].forEach(endpoint => expect(parseSubscription({ ...subscription, endpoint }), endpoint).toBeNull());
    [null, {}, { ...subscription, keys: { ...keys, auth: 'AA' } }, { ...subscription, keys: { ...keys, p256dh: 'AA' } }]
      .forEach(value => expect(parseSubscription(value)).toBeNull());
  });
});

describe('/api/push', () => {
  const request = (method, body) => new Request('https://example.com/api/push', { method, body: body && JSON.stringify(body) });
  const service = accepted => ({ publicKey: vi.fn(async () => 'KEY'), schedule: vi.fn(async () => accepted), cancel: vi.fn(async () => accepted) });

  it('公開鍵の取得、予約、取り消しができる', async () => {
    const push = service(true);
    expect(await (await handle(request('GET'), push)).json()).toEqual({ publicKey: 'KEY' });
    expect((await handle(request('POST', { subscription, reminder: { id: 'a' } }), push)).status).toBe(201);
    expect(push.schedule).toHaveBeenCalledWith(subscription, { id: 'a' });
    expect((await handle(request('DELETE', { subscription, id: 'a' }), push)).status).toBe(200);
    expect(push.cancel).toHaveBeenCalledWith(subscription, 'a');
  });

  it('正しくない内容は400、対応しないメソッドは405、送信側の失敗は500にする', async () => {
    expect((await handle(request('POST', {}), service(false))).status).toBe(400);
    expect((await handle(new Request('https://example.com/api/push', { method: 'POST', body: '{' }), service(false))).status).toBe(400);
    expect((await handle(request('PUT', {}), service(true))).status).toBe(405);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await handle(request('GET'), { publicKey: async () => { throw new Error('x'); } })).status).toBe(500);
  });
});
