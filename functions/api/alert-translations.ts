/**
 * 運行情報（お知らせ）の英訳
 * GET /api/alert-translations   配信中のお知らせの原文と英訳を返す
 *
 * 他人に翻訳を使われないよう、文章は受け取らず、配信中のお知らせだけを訳す。
 * 訳したものはKVに保存し、同じお知らせは一度しか訳さない。
 */

import { AlertText, readAlertTexts } from '../lib/alert-feed';
import { AlertTranslation, buildMessages, parseTranslation } from '../lib/alert-translation';

interface Env {
  AI: Ai;
  GTFS_DATA: KVNamespace;
}

const FEED_URL = 'http://opendata.sagabus.info/alert.pb';
const MODEL = '@cf/google/gemma-4-26b-a4b-it';
/** 訳し方（モデルや指示文）を変えたら上げる。保存済みの訳を使わなくなる */
const TRANSLATION_VERSION = 1;
const MAX_ALERTS = 30;
const MAX_TEXT_LENGTH = 3000;
const DAY_SECONDS = 86400;
const KEEP_SECONDS = 60 * DAY_SECONDS;
/** 正しく訳せなかったお知らせを、訳し直すまでの時間 */
const RETRY_SECONDS = DAY_SECONDS / 4;
const RESPONSE_CACHE_SECONDS = 60;

async function storageKey(alert: AlertText): Promise<string> {
  const source = JSON.stringify([alert.header, alert.description]);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return `alert-translation:v${TRANSLATION_VERSION}:${hash}`;
}

/** 保存済みの訳を返し、なければ訳して保存する。訳せなければnull */
async function translate(alert: AlertText, env: Env): Promise<AlertTranslation | null> {
  try {
    const key = await storageKey(alert);
    const saved = await env.GTFS_DATA.get<{ translation: AlertTranslation | null }>(key, 'json');
    if (saved) return saved.translation;

    const result: any = await env.AI.run(MODEL as any, {
      messages: buildMessages(alert),
      max_tokens: 3000,
      temperature: 0,
      chat_template_kwargs: { enable_thinking: false },
    } as any);
    const translation = parseTranslation(result?.response ?? result?.choices?.[0]?.message?.content, alert);
    if (!translation) console.warn('[Alert Translation] 訳を採用できませんでした', key);
    await env.GTFS_DATA.put(key, JSON.stringify({ translation }), {
      expirationTtl: translation ? KEEP_SECONDS : RETRY_SECONDS,
    });
    return translation;
  } catch (error) {
    // 無料枠の超過や一時的な障害。保存せず、次の機会に訳し直す
    console.error('[Alert Translation Error]', error);
    return null;
  }
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const cache = (caches as any).default as Cache;
  const cacheKey = new URL('/api/alert-translations', context.request.url).toString();
  try {
    const cached = await cache.match(cacheKey);
    if (cached) return cached as any;

    const feed = await fetch(FEED_URL);
    if (!feed.ok) throw new Error(`alert.pb: ${feed.status}`);
    const alerts = readAlertTexts(new Uint8Array(await feed.arrayBuffer()))
      .filter(({ header, description }) => header.length + description.length <= MAX_TEXT_LENGTH)
      .slice(0, MAX_ALERTS);
    const translated = await Promise.all(alerts.map((alert) => translate(alert, context.env)));

    const response = new Response(
      JSON.stringify({
        translations: alerts.flatMap((source, i) => (translated[i] ? [{ source, translation: translated[i] }] : [])),
      }),
      {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': `public, max-age=${RESPONSE_CACHE_SECONDS}`,
        },
      }
    );
    context.waitUntil(cache.put(cacheKey, response.clone() as any));
    return response as any;
  } catch (error) {
    console.error('[Alert Translation Error]', error);
    return new Response(JSON.stringify({ error: 'お知らせの翻訳を取得できませんでした', code: 'TRANSLATION_UNAVAILABLE' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    }) as any;
  }
};
