/**
 * TripReminder - 追跡画面の「乗車10分前に通知する」「降車の1つ前で通知する」
 * 予約はサーバー（/api/push）に預け、この端末にはオン・オフの表示に使う控えだけを残す。
 */
class TripReminder {
  /** @param {function(): void} onChange 状態が変わり、描き直しが必要なときに呼ぶ */
  constructor(onChange) {
    this.onChange = onChange;
    this.saving = null; // 設定している途中の通知のid
    this.error = null; // { id, key }
  }

  /** @returns {Element|null} 設定欄。乗る停留所が決まっていない便や、降りた後はnull */
  render(context) {
    if (context.fromIndex < 0) return null;
    const { h, t } = ViewUtils;
    const plans = TripReminder.plans(context);
    if (!plans) return null;
    const box = (...children) => h('div.trip-reminder', {}, children);
    if (plans.notToday) return box(h('p', {}, t('reminder.not_today')));

    const rows = [];
    // 使えない理由は2つの通知で同じため、まとめて1回だけ表示する
    const problem = plans.some(({ closed, id }) => !closed && !TripReminder.isSaved(id)) ? TripReminder.problem() : null;
    plans.forEach(plan => rows.push(...this.renderPlan(plan, context, problem)));
    if (problem) {
      rows.push(h('p', { id: 'trip-reminder-problem', role: 'status', class: problem === 'denied' ? 'is-error' : null }, t(`reminder.${problem}`)));
    }
    return box(...rows);
  }

  renderPlan(plan, context, problem) {
    const { h, t } = ViewUtils;
    const { type, id, closed } = plan;
    const noteId = `trip-reminder-${type}`;
    const time = window.timeUtils.formatTime(plan.sendAt.getHours(), plan.sendAt.getMinutes());
    const enabled = TripReminder.isSaved(id);
    const saving = this.saving === id;
    const failed = this.error && this.error.id === id && this.error.key !== problem ? this.error.key : null;
    let message = t(`reminder.${type}_${enabled ? 'scheduled' : 'hint'}`, { time, stop: plan.before });
    if (saving) message = t('reminder.saving');
    else if (closed) message = t(enabled ? 'reminder.done' : `reminder.${closed}`);
    else if (failed) message = t(`reminder.${failed}`);
    else if (problem && !enabled) message = null;

    const checkbox = h('input', {
      type: 'checkbox',
      'aria-describedby': message ? noteId : 'trip-reminder-problem',
      onchange: () => this.toggle(checkbox.checked, plan, context)
    });
    checkbox.checked = saving ? this.target : enabled;
    // 許可されていない場合は、設定を変えた後に押し直せるようにしておく
    checkbox.disabled = Boolean(this.saving || closed || (problem && problem !== 'denied' && !enabled));
    return [
      h('label', {}, checkbox, t(`reminder.${type}`)),
      message && h('p', { id: noteId, role: 'status', class: !saving && !closed && failed ? 'is-error' : null }, message)
    ];
  }

  /**
   * 次に乗る便の、乗車と降車の通知の予定を求める。closedは、もう設定できない理由
   * @returns {{type: string, id: string, sendAt: Date, until: Date, departAt: Date, dayStart: Date, closed: string|null}[]|{notToday: true}|null}
   */
  static plans({ trip, rows, fromIndex, toIndex, names, passed = null, tracked = false }, now = new Date()) {
    if (!window.serviceCalendar) return null;
    let runsToday = false;
    // 24時台以降の便は、前日のダイヤとして扱われる
    for (const offset of [-1, 0]) {
      const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
      const services = window.serviceCalendar.activeServices(dayStart);
      if (!services || !services.has(trip.service_id)) continue;
      if (offset === 0) runsToday = true;
      const at = time => new Date(dayStart.getTime() + TripReminder.minutesOf(time) * 60000);
      const departAt = at(rows[fromIndex].departure_time);
      const plans = [];
      if (departAt > now) {
        const sendAt = new Date(departAt.getTime() - 10 * 60000);
        plans.push({
          type: 'board', id: `board:${trip.trip_id}:${fromIndex}:${dayStart.getTime()}`,
          sendAt, until: departAt, departAt, dayStart, closed: sendAt <= now ? 'board_late' : null
        });
      }
      if (toIndex > fromIndex) {
        const sendAt = at(rows[toIndex - 1].arrival_time);
        const alightAt = at(rows[toIndex].arrival_time);
        // 遅れて走っている便は、時刻表の時刻を過ぎても、まだ着いていない
        const riding = tracked && passed !== null && passed < toIndex;
        if (alightAt > now || (riding && now - alightAt < TripReminder.MAX_DELAY)) {
          let closed = null;
          if (toIndex - fromIndex === 1) closed = 'alight_next';
          else if (departAt <= now && (passed === null ? sendAt <= now : passed >= toIndex - 1)) closed = 'alight_late';
          plans.push({
            type: 'alight', id: `alight:${trip.trip_id}:${toIndex}:${dayStart.getTime()}`,
            sendAt, until: new Date(alightAt.getTime() + TripReminder.MAX_DELAY), departAt, dayStart, closed,
            before: ViewUtils.stopName(names[toIndex - 1])
          });
        }
      }
      if (plans.length > 0) return plans;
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
    this.saving = plan.id;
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
    this.saving = null;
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
        alightIndex: plan.type === 'alight' ? toIndex : null,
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
        before: plan.before || '',
        url: `/#/live?${query}`
      }
    });
    TripReminder.save([...TripReminder.saved().filter(({ id }) => id !== plan.id), { id: plan.id, until: plan.until.getTime() }]);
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

  static isSaved(id) {
    return TripReminder.saved().some(item => item.id === id);
  }

  /** 予約の控え。終わった便の分は除く */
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
/** 降りる予定の時刻をこれだけ過ぎたら、通知は終わったとみなす（push-worker/src/reminder.tsのMAX_DELAY_MSと同じ） */
TripReminder.MAX_DELAY = 2 * 60 * 60 * 1000;

if (typeof window !== 'undefined') window.TripReminder = TripReminder;
if (typeof module !== 'undefined' && module.exports) module.exports = TripReminder;
