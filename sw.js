/**
 * Service Worker - プッシュ通知の受け取りだけを行う（画面やデータのキャッシュはしない）
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

const TEXTS = {
  ja: {
    title: (time, from) => `${time}発 ${from}`,
    trip: (route, to) => (to ? `${route}（${to}まで）` : route),
    late: minutes => `約${minutes}分遅れて運行しています。`,
    early: minutes => `約${minutes}分早く運行しています。`,
    onTime: 'ほぼ時刻表どおりに運行しています。',
    unknown: '遅れの情報はまだありません。'
  },
  en: {
    title: (time, from) => `${time} from ${from}`,
    trip: (route, to) => (to ? `${route} (to ${to})` : route),
    late: minutes => `Running about ${minutes} min late.`,
    early: minutes => `Running about ${minutes} min early.`,
    onTime: 'Running about on time.',
    unknown: 'No delay information yet.'
  }
};

/** 乗車10分前の通知の文章。時刻は時刻表のもので、遅れは本文で伝える */
function boardMessage({ lang, departAt, delay, route, from, to }) {
  const text = TEXTS[lang] || TEXTS.ja;
  const time = new Date(departAt).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tokyo' });
  let status = text.onTime;
  if (delay === null) status = text.unknown;
  else if (delay > 0) status = text.late(delay);
  else if (delay < 0) status = text.early(-delay);
  return { title: text.title(time, from), body: `${text.trip(route, to)}\n${status}` };
}

self.addEventListener('push', event => {
  const data = event.data.json();
  const { title, body } = boardMessage(data);
  // iPhoneでは、受け取ったら必ず通知を表示しないと、購読が取り消される。
  // tagが同じ通知は置き換わるため、再送で2回届いても1件だけになる
  event.waitUntil(self.registration.showNotification(title, {
    body,
    lang: data.lang,
    icon: '/icons/icon-192.png',
    tag: data.id,
    data: { url: data.url }
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const { url } = event.notification.data;
    const [opened] = await self.clients.matchAll({ type: 'window' });
    if (!opened) return self.clients.openWindow(url);
    await opened.focus();
    return opened.navigate(url).catch(() => self.clients.openWindow(url));
  })());
});
