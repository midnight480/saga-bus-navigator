/** 通知が実機に届くかを確かめる画面（確認用。本番には載せない） */
(() => {
  const status = document.getElementById('status');
  const buttons = Array.from(document.querySelectorAll('button'));
  const show = text => { status.textContent = text; };
  let publicKey = '';

  async function api(method, body) {
    const response = await fetch('/api/push', {
      method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(`${response.status} ${result.error}`);
    return result;
  }

  async function subscribe() {
    // 許可を求める画面は、ボタンを押した直後でないと出せない
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error(`通知が許可されていません（${permission}）`);
    const registration = await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    return existing || registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
  }

  async function run(action) {
    buttons.forEach(button => { button.disabled = true; });
    try {
      show(await action());
    } catch (error) {
      show(`失敗しました: ${error.message}`);
    }
    buttons.forEach(button => { button.disabled = false; });
  }

  buttons.filter(button => button.dataset.delay).forEach(button => button.addEventListener('click', () => run(async () => {
    const { sendAt } = await api('POST', { subscription: await subscribe(), delaySeconds: Number(button.dataset.delay) });
    return `${new Date(sendAt).toLocaleTimeString('ja-JP')} に通知します。画面を消して待ってください。`;
  })));
  document.getElementById('cancel').addEventListener('click', () => run(async () => {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return '予約はありません。';
    await api('DELETE', { subscription });
    await subscription.unsubscribe();
    return '予約を取り消しました。';
  }));

  run(async () => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      return 'この開き方では通知を使えません。iPhoneは、共有ボタンから「ホーム画面に追加」し、追加したアイコンから開いてください（iOS 16.4以降）。';
    }
    await navigator.serviceWorker.register('/sw.js');
    ({ publicKey } = await api('GET'));
    return '準備ができました。';
  });
})();
