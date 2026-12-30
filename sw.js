/**
 * Service Worker - プッシュ通知の受け取りだけを行う（画面やデータのキャッシュはしない）
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  const data = event.data ? event.data.json() : {};
  const time = value => new Date(value).toLocaleTimeString('ja-JP');
  // iPhoneでは、受け取ったら必ず通知を表示しないと、購読が取り消される
  event.waitUntil(self.registration.showNotification('佐賀バスナビ', {
    body: `テストの通知です。予定 ${time(data.sendAt)}、送信 ${time(data.sentAt)}、受信 ${time(Date.now())}`,
    icon: '/icons/icon-192.png',
    tag: `test-${data.sendAt}`,
    data: { url: '/push-test.html' }
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const { url } = event.notification.data;
    const windows = await self.clients.matchAll({ type: 'window' });
    const opened = windows.find(client => new URL(client.url).pathname === url);
    return opened ? opened.focus() : self.clients.openWindow(url);
  })());
});
