/**
 * StopListView - 停留所の一覧画面
 * 路線の停留所を通る順に縦に並べ、走行中のバスの位置を重ねる。
 * 停留所を押すと「ここから乗る」「ここで降りる」を選べる。
 */
class StopListView {
  constructor(context) {
    Object.assign(this, context);
    this.panel = document.getElementById('stop-list');
    this.stopById = new Map(this.dataLoader.gtfsStops.map(stop => [stop.stop_id, stop]));
    this.patternsByRoute = new Map();
    this.routeId = '';
    this.patternKey = null;
    this.userChose = false; // 行き先を自分で選んだら、更新のときに勝手に切り替えない
    this.openIndex = null;
    this.trip = { from: null, to: null };
    ['favoritesChanged', 'routeColorsChanged', 'languageChanged'].forEach(name => {
      window.addEventListener(name, () => this.refresh());
    });
  }

  /**
   * 便を、行き先と停留所の並びが同じものにまとめる（便数の多い順）
   * @returns {Array<{key, headsign, stopIds, trips: Array<{id, serviceId, minutes}>}>}
   */
  static patterns(trips, stopTimes) {
    const rowsByTrip = new Map(trips.map(trip => [trip.trip_id, []]));
    stopTimes.forEach(row => {
      const rows = rowsByTrip.get(row.trip_id);
      if (rows) rows.push(row);
    });
    const patterns = new Map();
    trips.forEach(trip => {
      const rows = rowsByTrip.get(trip.trip_id).sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence));
      if (rows.length === 0) return;
      const headsign = trip.trip_headsign || '';
      const stopIds = rows.map(row => row.stop_id);
      const key = [headsign, ...stopIds].join('|');
      if (!patterns.has(key)) patterns.set(key, { key, headsign, stopIds, trips: [] });
      patterns.get(key).trips.push({
        id: trip.trip_id,
        serviceId: trip.service_id,
        minutes: rows.map(row => {
          const [hour, minute] = row.departure_time.split(':').map(Number);
          return hour * 60 + minute;
        })
      });
    });
    return Array.from(patterns.values()).sort((a, b) => b.trips.length - a.trips.length);
  }

  /**
   * 停留所ごとに、次に来るバスの時刻を求める
   * @param {Array} trips - 今日走る便
   * @param {number} now - 現在時刻（0時からの分）
   * @param {Map<string, {passed: number|null, delay: number|null}>} running - 走行中の便の位置と遅れ（不明ならnull）
   * @returns {Array<{scheduled: number, wait: number|null}|null>} waitは、遅れがわからず予定時刻を過ぎた場合null
   */
  static nextArrivals(trips, stopCount, now, running) {
    return Array.from({ length: stopCount }, (_, index) => {
      let next = null;
      trips.forEach(trip => {
        const live = running.get(trip.id);
        const known = live && live.passed !== null;
        if (known && index <= live.passed) return;
        const wait = trip.minutes[index] + (live ? Math.max(0, live.delay) : 0) - now;
        // 位置がわかっているバスは、予定時刻を過ぎていてもまだ来ていない
        if (wait < 0 && !known) return;
        if (next && wait >= next.wait) return;
        next = { scheduled: trip.minutes[index], wait, unknown: wait < 0 && live.delay === null };
      });
      return next && { scheduled: next.scheduled, wait: next.unknown ? null : Math.max(0, next.wait) };
    });
  }

  patternsOf(routeId) {
    if (!this.patternsByRoute.has(routeId)) {
      this.patternsByRoute.set(routeId, StopListView.patterns(
        this.dataLoader.trips.filter(trip => trip.route_id === routeId), this.dataLoader.stopTimes));
    }
    return this.patternsByRoute.get(routeId);
  }

  /** 深夜0時以降の便は、前日のダイヤの24時台以降として扱う */
  static isLateNight(now) {
    return now.getHours() < 4;
  }

  /** 今日走る便。運行日がわからない場合は空にし、違う日の時刻を出さない */
  todayTrips(pattern) {
    const now = new Date();
    const serviceDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (StopListView.isLateNight(now) ? 1 : 0));
    const active = window.serviceCalendar && window.serviceCalendar.activeServices(serviceDate);
    return active ? pattern.trips.filter(trip => active.has(trip.serviceId)) : [];
  }

  vehiclesOf(pattern) {
    const ids = new Set(pattern.trips.map(trip => trip.id));
    return window.liveView.vehicles.filter(({ trip }) => ids.has(trip.trip_id));
  }

  /** 次のバスの候補。年末年始などは、運行日のデータと違うダイヤの便番号で位置が配信されることがあるため、走行中の便は必ず含める */
  static candidateTrips(pattern, today, running) {
    return pattern.trips.filter(trip => running.has(trip.id) || today.includes(trip));
  }

  static nowMinutes(now = new Date()) {
    return (now.getHours() + (StopListView.isLateNight(now) ? 24 : 0)) * 60 + now.getMinutes();
  }

  /** 走行中のバスがある行き先、次の始発が早い行き先の順に選ぶ */
  defaultPattern(patterns) {
    const now = StopListView.nowMinutes();
    const score = pattern => {
      if (this.vehiclesOf(pattern).length > 0) return -1;
      const starts = this.todayTrips(pattern).map(trip => trip.minutes[0]).filter(minutes => minutes >= now);
      return Math.min(Infinity, ...starts);
    };
    return patterns.map(pattern => ({ pattern, score: score(pattern) }))
      .reduce((best, item) => (item.score < best.score ? item : best)).pattern;
  }

  show(params) {
    const routeId = params.get('route') || '';
    if (routeId !== this.routeId) {
      this.routeId = routeId;
      this.patternKey = null;
      this.userChose = false;
      this.openIndex = null;
      this.trip = { from: null, to: null };
    }
    this.render();
  }

  /** 表示中のときだけ描き直す */
  refresh() {
    if (window.appShell.current === 'stops') this.render();
  }

  render() {
    const { h, t, routeName, routeStar } = ViewUtils;
    const route = this.routeById.get(this.routeId);
    const patterns = route ? this.patternsOf(this.routeId) : [];
    if (patterns.length === 0) {
      ViewUtils.rerender(this.panel, [
        h('p.empty-note', {}, t('stops.choose_route')),
        h('a.secondary-button', { href: '#/routes' }, t('favorites.go_routes'))
      ]);
      return;
    }

    if (!this.userChose && (!this.patternKey || !this.hadLive)) this.patternKey = this.defaultPattern(patterns).key;
    this.hadLive = Boolean(window.liveView.updatedAt);
    const pattern = patterns.find(item => item.key === this.patternKey);
    const today = this.todayTrips(pattern);
    const vehicles = this.vehiclesOf(pattern);
    const running = new Map(vehicles.map(vehicle => [vehicle.trip.trip_id, {
      passed: window.liveView.passedIndex(vehicle),
      delay: window.liveView.controller.calculateDelay(vehicle.position, vehicle.trip)
    }]));
    const next = StopListView.nextArrivals(
      StopListView.candidateTrips(pattern, today, running), pattern.stopIds.length, StopListView.nowMinutes(), running);

    ViewUtils.rerender(this.panel, [
      h('div.route-detail-head', { color: this.colors.get(this.routeId) },
        h('span.route-swatch', { 'aria-hidden': 'true' }),
        h('h2', {}, routeName(route.route_long_name)),
        routeStar(this.routeId, route.route_long_name)),
      this.renderSelect(patterns),
      h('p.status-text', { role: 'status' }, this.statusText(today, vehicles, next)),
      this.renderJumps(pattern, vehicles, running),
      h('ol.stop-line.stop-board', { color: this.colors.get(this.routeId) }, this.renderRows(pattern, vehicles, running, next)),
      h('div.route-detail-actions', {},
        h('button.secondary-button', { onclick: () => window.appShell.navigate('live', { route: this.routeId }) }, t('stops.show_map'))),
      this.renderTripBar()
    ]);
  }

  statusText(today, vehicles, next) {
    const { t } = ViewUtils;
    const live = window.liveView;
    if (today.length === 0 && vehicles.length === 0) return t('stops.not_today');
    if (vehicles.length === 0 && next.every(item => !item)) return t('stops.finished');
    if (live.unavailable) return t('live.unavailable');
    if (!live.updatedAt) return t('live.loading');
    const time = window.timeUtils.formatTime(live.updatedAt.getHours(), live.updatedAt.getMinutes());
    const summary = vehicles.length > 0 ? t('live.count', { count: vehicles.length }) : t('live.none');
    return `${summary}（${t('live.updated', { time })}）`;
  }

  renderSelect(patterns) {
    const { h, t } = ViewUtils;
    if (patterns.length === 1) return h('p.stop-board-bound', {}, this.patternLabel(patterns[0], patterns));
    const option = pattern => {
      const count = this.vehiclesOf(pattern).length;
      const label = this.patternLabel(pattern, patterns);
      return h('option', { value: pattern.key }, count > 0 ? `${label} ・${t('live.count', { count })}` : label);
    };
    const runs = pattern => this.todayTrips(pattern).length > 0 || this.vehiclesOf(pattern).length > 0;
    const others = patterns.filter(pattern => !runs(pattern));
    const select = h('select.form-input', {
      'aria-label': t('stops.bound'),
      onchange: event => {
        this.patternKey = event.target.value;
        this.userChose = true;
        this.openIndex = null;
        this.render();
      }
    },
    patterns.filter(runs).map(option),
    others.length > 0 && h('optgroup', { label: t('stops.not_today') }, others.map(option)));
    select.value = this.patternKey;
    return select;
  }

  /** 行き先の名前。同じ名前が複数あるときは、始発の停留所と停留所の数で区別する */
  patternLabel(pattern, patterns) {
    const { t } = ViewUtils;
    const first = item => this.nameOf(item.stopIds[0]);
    const name = item => ViewUtils.headsign(item.headsign) || t('results.bound_for', { name: this.nameOf(item.stopIds[item.stopIds.length - 1]) });
    const same = patterns.filter(item => name(item) === name(pattern));
    if (same.length === 1) return name(pattern);
    const from = t('stops.starts_at', { name: first(pattern) });
    return same.filter(item => first(item) === first(pattern)).length === 1
      ? `${name(pattern)} ${from}`
      : `${name(pattern)} ${from}・${t('stops.count', { count: pattern.stopIds.length })}`;
  }

  /** 乗り場の違いをまとめた停留所名 */
  groupOf(stopId) {
    const stop = this.stopById.get(stopId);
    return stop ? this.stopGroups.toGroup(stop.stop_name) : '';
  }

  nameOf(stopId) {
    return ViewUtils.stopName(this.groupOf(stopId));
  }

  renderRows(pattern, vehicles, running, next) {
    const buses = new Map(); // 通過した停留所の添字 -> バス
    vehicles.forEach(vehicle => {
      const { passed } = running.get(vehicle.trip.trip_id);
      const key = passed === null ? 'unknown' : passed;
      if (!buses.has(key)) buses.set(key, []);
      buses.get(key).push(vehicle);
    });
    const busRows = key => (buses.get(key) || []).map(vehicle => this.renderBus(vehicle, pattern, running.get(vehicle.trip.trip_id).passed));
    return [
      ...busRows('unknown'),
      ...busRows(-1),
      ...pattern.stopIds.flatMap((stopId, index) => [this.renderStop(stopId, index, next[index]), ...busRows(index)])
    ];
  }

  /** 一覧が長いので、走行中のバスの行まで移動するボタンを上に出す */
  renderJumps(pattern, vehicles, running) {
    const { h, t } = ViewUtils;
    if (vehicles.length === 0) return null;
    const passedOf = vehicle => running.get(vehicle.trip.trip_id).passed;
    return h('div.chip-row.stop-board-jumps', { role: 'group', 'aria-label': t('stops.jump') },
      vehicles.slice().sort((a, b) => passedOf(a) - passedOf(b)).map(vehicle => h('button.chip', {
        onclick: () => {
          const row = Array.from(this.panel.querySelectorAll('.stop-board-bus'))
            .find(item => item.dataset.trip === vehicle.trip.trip_id);
          if (!row) return;
          row.scrollIntoView({ block: 'center' });
          row.querySelector('button').focus({ preventScroll: true });
        }
      }, this.placeOf(vehicle, pattern, passedOf(vehicle)))));
  }

  /** バスがどこにいるか（例: 佐賀駅バスセンターへ走行中） */
  placeOf(vehicle, pattern, passed) {
    const { t } = ViewUtils;
    if (passed === null) return t('stops.position_unknown');
    // 終点に着いた後は、次の停留所がない
    const atStop = passed >= 0 && (window.liveView.isStopped(vehicle) || passed === pattern.stopIds.length - 1);
    return atStop
      ? t('stops.stopped', { name: this.nameOf(pattern.stopIds[passed]) })
      : t('stops.heading', { name: this.nameOf(pattern.stopIds[passed + 1]) });
  }

  renderBus(vehicle, pattern, passed) {
    const { h } = ViewUtils;
    const { trip, status } = vehicle;
    const place = this.placeOf(vehicle, pattern, passed);
    return h('li.stop-board-bus', { 'data-trip': trip.trip_id },
      h('button', {
        onclick: () => window.appShell.navigate('live', { trip: trip.trip_id })
      }, h('strong', {}, place), h(`span.live-state.is-${status.state}`, {}, status.message)));
  }

  renderStop(stopId, index, next) {
    const { h, t } = ViewUtils;
    const group = this.groupOf(stopId);
    const isOpen = this.openIndex === index;
    const pad = value => String(value).padStart(2, '0');
    const { from, to } = this.trip;
    return h('li', { class: isOpen ? 'is-open' : null },
      h('button.stop-board-stop', {
        'aria-expanded': String(isOpen),
        onclick: () => {
          this.openIndex = isOpen ? null : index;
          this.render();
        }
      },
      h('span', {}, this.nameOf(stopId),
        group === from && h('b.stop-tag', {}, t('search.departure_stop')),
        group === to && h('b.stop-tag', {}, t('search.arrival_stop'))),
      next && h('span.stop-board-time', {},
        h('time', {}, `${pad(Math.floor(next.scheduled / 60) % 24)}:${pad(next.scheduled % 60)}`),
        next.wait !== null && next.wait < 60 && h('small', {}, next.wait === 0 ? t('live.approaching') : t('results.in_minutes', { minutes: next.wait })))),
      isOpen && h('div.stop-board-actions', {},
        h('button.secondary-button', { onclick: () => this.choose('from', group) }, t('network.ride_from')),
        h('button.secondary-button', { onclick: () => this.choose('to', group) }, t('network.ride_to')),
        h('button.text-button', { onclick: () => window.mapController.showTimetable(stopId) }, t('map.view_timetable'))));
  }

  /** 乗る停留所と降りる停留所がそろったら、そのまま検索する */
  choose(side, group) {
    const other = side === 'from' ? 'to' : 'from';
    this.trip[side] = group;
    if (this.trip[other] === group) this.trip[other] = null;
    this.openIndex = null;
    const { from, to } = this.trip;
    if (!from || !to) {
      this.render();
      return;
    }
    this.trip = { from: null, to: null };
    window.appShell.navigate('search');
    window.searchView.setTrip(from, to, true);
  }

  /** 片方だけ選んだときに、次にすることを画面の下に出す */
  renderTripBar() {
    const { h, t, stopName } = ViewUtils;
    const { from, to } = this.trip;
    if (!from && !to) return null;
    return h('div.stop-board-bar', { role: 'status' },
      h('span', {}, t(from ? 'stops.choose_to' : 'stops.choose_from', { name: stopName(from || to) })),
      h('button.text-button', {
        onclick: () => {
          this.trip = { from: null, to: null };
          this.render();
        }
      }, t('stops.clear')));
  }
}

if (typeof window !== 'undefined') window.StopListView = StopListView;
if (typeof module !== 'undefined' && module.exports) module.exports = StopListView;
