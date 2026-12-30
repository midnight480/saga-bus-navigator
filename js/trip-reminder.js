/**
 * TripReminder - 追跡画面の「乗車10分前に通知する」
 * 予約はサーバー（/api/push）に預け、この端末にはオン・オフの表示に使う控えだけを残す。
 */
class TripReminder {
  /** @param {function(): void} onChange 状態が変わり、描き直しが必要なときに呼ぶ */
  constructor(onChange) {
    this.onChange = onChange;
    this.saving = false;
    this.error = null; // { id, key }
  }

  /** @returns {Element|null} 設定欄。乗る停留所が決まっていない便や、出発した後はnull */
  render(context) {
    if (context.fromIndex < 0) return null;
    const { h, t } = ViewUtils;
    const plan = TripReminder.plan(context);
    if (!plan) return null;
    const box = (...children) => h('div.trip-reminder', {}, children);
    if (plan.notToday) return box(h('p', {}, t('reminder.not_today')));

    const time = window.timeUtils.formatTime(plan.sendAt.getHours(), plan.sendAt.getMinutes());
    const enabled = TripReminder.saved().some(({ id }) => id === plan.id);
    const problem = enabled ? null : TripReminder.problem();
    const late = plan.sendAt <= new Date();
    const failed = this.error && this.error.id === plan.id ? this.error.key : null;
    let message = t(enabled ? 'reminder.scheduled' : 'reminder.hint', { time });
    if (this.saving) message = t('reminder.saving');
    else if (late) message = t(enabled ? 'reminder.done' : 'reminder.too_late', { time });
    else if (problem || failed) message = t(`reminder.${problem || failed}`);

    const checkbox = h('input', {
      type: 'checkbox',
      'aria-describedby': 'trip-reminder-note',
      onchange: () => this.toggle(checkbox.checked, plan, context)
    });
    checkbox.checked = this.saving ? this.target : enabled;
    // 許可されていない場合は、設定を変えた後に押し直せるようにしておく
    checkbox.disabled = this.saving || late || (Boolean(problem) && problem !== 'denied');
    return box(
      h('label', {}, checkbox, t('reminder.board')),
      h('p', { id: 'trip-reminder-note', role: 'status', class: !this.saving && !late && (problem === 'denied' || failed) ? 'is-error' : null }, message));
  }

  /**
   * 次に乗る停留所を出発する日時を求める
   * @returns {{id: string, sendAt: Date, departAt: Date, dayStart: Date}|{notToday: true}|null}
   */
  static plan({ trip, rows, fromIndex }, now = new Date()) {
    if (!window.serviceCalendar) return null;
    const minutes = TripReminder.minutesOf(rows[fromIndex].departure_time);
    let runsToday = false;
    // 24時台以降の便は、前日のダイヤとして扱われる
    for (const offset of [-1, 0]) {
      const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
      const services = window.serviceCalendar.activeServices(dayStart);
      if (!services || !services.has(trip.service_id)) continue;
      if (offset === 0) runsToday = true;
      const departAt = new Date(dayStart.getTime() + minutes * 60000);
      if (departAt <= now) continue;
      return {
        id: `board:${trip.trip_id}:${fromIndex}:${dayStart.getTime()}`,
        sendAt: new Date(departAt.getTime() - 10 * 60000),
        departAt,
        dayStart
      };
    }
    return runsToday ? null : { notToday: true };
  }

  static minutesOf(time) {
    const [hour, minute] = time.split(':').map(Number);
    return hour * 60 + minute;
  }

  /** 通知を使えない理由。使える場合はnull */
  static problem() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      return PwaGuide.platform() === 'ios' && !PwaGuide.isInstalled() ? 'install_ios' : 'unsupported';
    }
    return Notification.permission === 'denied' ? 'denied' : null;
  }

  async toggle(on, plan, context) {
    this.saving = true;
    this.target = on;
    this.error = null;
    try {
      // 許可を求める画面は、押した直後でないと出せないため、ほかの処理より先に行う
      const permission = on ? Notification.requestPermission() : null;
      this.onChange();
      if (on && await permission !== 'granted') throw Object.assign(new Error('通知が許可されていません'), { key: 'denied' });
      if (on) await TripReminder.schedule(plan, context);
      else await TripReminder.cancel(plan);
    } catch (error) {
      console.warn('[TripReminder] 通知を設定できませんでした:', error);
      this.error = { id: plan.id, key: error.key || 'failed' };
    }
    this.saving = false;
    this.onChange();
  }

  static async schedule(plan, { trip, rows, fromIndex, toIndex, names, route, stopById }) {
    const { stopName, routeName } = ViewUtils;
    const subscription = await TripReminder.subscribe();
    const query = new URLSearchParams({ trip: trip.trip_id, from: names[fromIndex] });
    if (toIndex >= 0) query.set('to', names[toIndex]);
    await TripReminder.request('POST', {
      subscription,
      reminder: {
        id: plan.id,
        tripId: trip.trip_id,
        departAt: plan.departAt.getTime(),
        dayStart: plan.dayStart.getTime(),
        // サーバーは時刻表を持たないため、遅れを求めるのに必要な分だけ渡す
        stops: rows.map(row => {
          const stop = stopById.get(row.stop_id) || {};
          return [Number(row.stop_sequence), TripReminder.minutesOf(row.arrival_time), Number(stop.stop_lat) || 0, Number(stop.stop_lon) || 0];
        }),
        lang: window.uiController.translationManager.getLanguage() === 'en' ? 'en' : 'ja',
        route: routeName(route.route_long_name),
        from: stopName(names[fromIndex]),
        to: toIndex >= 0 ? stopName(names[toIndex]) : '',
        url: `/#/live?${query}`
      }
    });
    TripReminder.save([...TripReminder.saved().filter(({ id }) => id !== plan.id), { id: plan.id, until: plan.departAt.getTime() }]);
  }

  static async cancel(plan) {
    const registration = await navigator.serviceWorker.getRegistration('/');
    const subscription = registration && await registration.pushManager.getSubscription();
    // 端末側で購読が消えていれば、通知は届かないので、控えだけを消す
    if (subscription) await TripReminder.request('DELETE', { subscription, id: plan.id });
    TripReminder.save(TripReminder.saved().filter(({ id }) => id !== plan.id));
  }

  static async subscribe() {
    await navigator.serviceWorker.register('/sw.js');
    const { pushManager } = await navigator.serviceWorker.ready;
    const { publicKey } = await TripReminder.request('GET');
    const options = { userVisibleOnly: true, applicationServerKey: publicKey };
    try {
      return await pushManager.subscribe(options);
    } catch (error) {
      // サーバーの鍵が変わったときは、古い購読を解除しないと購読できない
      const old = await pushManager.getSubscription();
      if (!old) throw error;
      await old.unsubscribe();
      return pushManager.subscribe(options);
    }
  }

  static async request(method, body) {
    const response = await fetch('/api/push', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body)
    });
    if (!response.ok) throw new Error(`/api/push ${response.status}`);
    return response.json();
  }

  /** 予約の控え。出発した便の分は除く */
  static saved() {
    try {
      const list = JSON.parse(localStorage.getItem(TripReminder.STORAGE_KEY)) || [];
      return list.filter(({ until }) => until > Date.now());
    } catch {
      return [];
    }
  }

  static save(list) {
    localStorage.setItem(TripReminder.STORAGE_KEY, JSON.stringify(list));
  }
}

TripReminder.STORAGE_KEY = 'tripReminders';

if (typeof window !== 'undefined') window.TripReminder = TripReminder;
if (typeof module !== 'undefined' && module.exports) module.exports = TripReminder;
