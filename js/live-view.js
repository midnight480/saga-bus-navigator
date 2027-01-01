/**
 * LiveView - バス位置画面
 * 車両マーカーの作成はRealtimeVehicleControllerが行い、ここでは路線の色付け・絞り込み・
 * 走行中のバスの一覧を担当する。
 */
class LiveView {
  constructor(context) {
    Object.assign(this, context);
    this.controller = null;
    this.vehicles = [];
    this.endedTrips = new Set(); // 配信は続いているが、運行を終えた便
    this.updatedAt = null;
    this.unavailable = false;
    this.filter = { routeId: '', favoritesOnly: false };
    this.routeLine = null;
    this.tripById = new Map(this.dataLoader.trips.map(trip => [trip.trip_id, trip]));
    this.stopById = new Map(this.dataLoader.gtfsStops.map(stop => [stop.stop_id, stop]));

    this.tracking = null; // 追跡中の便 {tripId, from, to}
    this.reminder = new TripReminder(() => this.renderTrip());
    this.tripPanel = document.getElementById('live-trip');
    this.list = document.getElementById('live-list');
    this.status = document.getElementById('live-status');
    this.routeSelect = document.getElementById('live-route');
    this.favoritesToggle = document.getElementById('live-favorites');
    this.banner = document.getElementById('alert-banner');
    this.stopsButton = document.getElementById('live-stops');
    this.stopsButton.addEventListener('click', () => window.appShell.navigate('stops', { route: this.filter.routeId }));

    this.routeSelect.addEventListener('change', () =>
      window.appShell.navigate('live', this.routeSelect.value ? { route: this.routeSelect.value } : {}));
    this.favoritesToggle.addEventListener('click', () => {
      this.filter = { routeId: '', favoritesOnly: !this.filter.favoritesOnly };
      this.tracking = null;
      this.drawRouteLine();
      this.render();
      this.fit();
    });
    // 運行状況の文は受信時の言語で作られているので、描き直す前に作り直す
    window.addEventListener('languageChanged', () => {
      this.vehicles.forEach(vehicle => {
        vehicle.status = this.controller.determineVehicleStatus(vehicle.position, vehicle.trip);
      });
    });
    ['favoritesChanged', 'routeColorsChanged', 'languageChanged'].forEach(name => {
      window.addEventListener(name, () => this.render());
    });
    // 翻訳データより先に運行情報が届くことがあるため、翻訳の準備ができたら描き直す
    window.addEventListener('languageChanged', () => this.renderAlertBanner());
    // 位置情報が更新されなくても、時刻表からの推定を進める
    setInterval(() => {
      if (this.tracking && window.appShell.current === 'live') this.renderTrip();
    }, 30000);
    this.render();
  }

  get map() {
    return window.liveMapController && window.liveMapController.map;
  }

  show(params) {
    if (this.map) this.map.invalidateSize();
    const trip = this.tripById.get(params.get('trip'));
    this.tracking = trip ? { tripId: trip.trip_id, from: params.get('from'), to: params.get('to') } : null;
    const routeId = trip ? trip.route_id : params.get('route') || '';
    this.setRoute(routeId);
  }

  /** リアルタイムデータの更新を受け取る */
  attach(realtimeDataLoader, controller) {
    this.controller = controller;
    // RealtimeVehicleControllerがマーカーを更新した後に処理する
    const after = callback => data => setTimeout(() => callback(data), 0);
    realtimeDataLoader.addEventListener('vehiclePositionsUpdated', after(data => this.setVehicles(data)));
    realtimeDataLoader.addEventListener('tripUpdatesUpdated', after(() => this.setVehicles(realtimeDataLoader.vehiclePositions)));
    realtimeDataLoader.addEventListener('alertsUpdated', after(() => this.renderAlertBanner()));
  }

  showUnavailable(dataType) {
    if (dataType && !String(dataType).toLowerCase().includes('vehicle')) return;
    this.unavailable = true;
    this.render();
  }

  setVehicles(positions) {
    const first = this.updatedAt === null;
    this.endedTrips = new Set();
    this.vehicles = (positions || []).map(position => {
      const trip = this.tripById.get(position.tripId);
      if (!trip) return null;
      const status = this.controller.determineVehicleStatus(position, trip);
      if (status.state === 'after_end') {
        this.endedTrips.add(trip.trip_id);
        return null;
      }
      return { position, trip, status, route: this.routeById.get(trip.route_id) };
    }).filter(vehicle => vehicle && vehicle.route);
    this.updatedAt = new Date();
    this.unavailable = false;

    // 配信データから消えた車両のマーカーを取り除く
    const active = new Set(this.vehicles.map(vehicle => vehicle.trip.trip_id));
    Array.from(window.liveMapController.vehicleMarkers.keys()).forEach(tripId => {
      if (!active.has(tripId)) window.liveMapController.removeVehicleMarker(tripId);
    });
    this.render();
    if (first) this.fit();
  }

  setRoute(routeId) {
    this.filter = { routeId: this.routeById.has(routeId) ? routeId : '', favoritesOnly: this.filter.favoritesOnly && !routeId };
    this.render();
    this.drawRouteLine().then(() => this.fit());
  }

  visibleVehicles() {
    const { routeId, favoritesOnly } = this.filter;
    return this.vehicles.filter(({ trip }) =>
      (!this.tracking || trip.trip_id === this.tracking.tripId) &&
      (!routeId || trip.route_id === routeId) &&
      (!favoritesOnly || window.favorites.hasRoute(trip.route_id)));
  }

  /** 路線を1つ選んだときは、その経路も地図に描く */
  async drawRouteLine() {
    const routeId = this.filter.routeId;
    if (this.routeLine) this.routeLine.remove();
    this.routeLine = null;
    if (!routeId || !this.map) return;
    try {
      const network = await RouteNetwork.load(this.dataLoader);
      const route = network.find(item => item.id === routeId);
      if (!route || this.filter.routeId !== routeId) return;
      if (this.routeLine) this.routeLine.remove();
      this.routeLine = L.polyline(route.lines, {
        color: this.colors.get(routeId), weight: 5, opacity: 0.7, interactive: false
      }).addTo(this.map);
    } catch (error) {
      console.warn('[LiveView] 経路を描画できませんでした:', error);
    }
  }

  fit() {
    if (!this.map || window.appShell.current !== 'live') return;
    const bounds = L.latLngBounds(this.visibleVehicles().map(({ position }) => [position.latitude, position.longitude]));
    if (this.routeLine) bounds.extend(this.routeLine.getBounds());
    if (bounds.isValid()) this.map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
  }

  /** いま向かっている（または停車中の）停留所名 */
  currentStop({ position, trip }) {
    if (!position.currentStopSequence) return null;
    const row = this.controller.getStopTimesForTrip(trip.trip_id)
      .find(st => parseInt(st.stop_sequence) === position.currentStopSequence);
    const stop = row && this.stopById.get(row.stop_id);
    return stop ? ViewUtils.stopName(this.stopGroups.toGroup(stop.stop_name)) : null;
  }

  isStopped({ position }) {
    return position.currentStatus === 1 || position.currentStatus === 'STOPPED_AT';
  }

  /** 通過済みの最後の停留所の位置（stop_timesの配列の添字）。まだ始発を出ていない場合は-1、不明な場合はnull */
  passedIndex(vehicle) {
    const { position, trip } = vehicle;
    const rows = this.controller.getStopTimesForTrip(trip.trip_id);
    if (!position.currentStopSequence) return this.nearestSegment(position, rows);
    const index = rows.findIndex(st => parseInt(st.stop_sequence) === position.currentStopSequence);
    if (index < 0) return null;
    // 到着済みの停留所の停車順を送り続ける車両があるため、到着の記録も使う
    const arrived = this.controller.lastArrivedSequence(trip.trip_id);
    return this.isStopped(vehicle) || arrived >= position.currentStopSequence ? index : index - 1;
  }

  /** 停車順が配信されない車両は、緯度・経度に一番近い停留所間を走っているとみなす。1km以上離れていればnull */
  nearestSegment({ latitude, longitude }, rows) {
    const scale = Math.cos(latitude * Math.PI / 180);
    // 車両を原点とした座標（m）
    const points = rows.map(row => {
      const stop = this.stopById.get(row.stop_id);
      return stop && [(Number(stop.stop_lon) - longitude) * 111000 * scale, (Number(stop.stop_lat) - latitude) * 111000];
    });
    let nearest = null;
    let shortest = 1000;
    for (let i = 0; i + 1 < points.length; i++) {
      if (!points[i] || !points[i + 1]) continue;
      const [ax, ay] = points[i];
      const dx = points[i + 1][0] - ax;
      const dy = points[i + 1][1] - ay;
      const ratio = Math.min(1, Math.max(0, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      const distance = Math.hypot(ax + dx * ratio, ay + dy * ratio);
      if (distance < shortest) {
        shortest = distance;
        nearest = i;
      }
    }
    return nearest;
  }

  /** 今日のダイヤでの現在時刻（0時からの分）。今日運行しない便はnull */
  serviceMinutes(trip, now = new Date()) {
    // 深夜0時以降の便は、前日のダイヤの24時台以降として扱われる
    const lateNight = now.getHours() < 4;
    const serviceDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (lateNight ? 1 : 0));
    const services = window.serviceCalendar && window.serviceCalendar.activeServices(serviceDate);
    if (!services || !services.has(trip.service_id)) return null;
    return (now.getHours() + (lateNight ? 24 : 0)) * 60 + now.getMinutes();
  }

  /** 運行を終えた便か。終点の予定から60分を過ぎたら終わったとみなす（RealtimeVehicleControllerのisRunningLateと同じ） */
  hasEnded(trip) {
    if (this.endedTrips.has(trip.trip_id)) return true;
    const current = this.serviceMinutes(trip);
    const last = this.stopTimesOf(trip.trip_id).at(-1);
    if (current === null || !last) return false;
    const [hour, minute] = last.arrival_time.split(':').map(Number);
    return current - (hour * 60 + minute) > 60;
  }

  /** 位置情報がない便の通過済みの停留所を、時刻表と遅れの情報から推定する。今日運行しない便や発車前はnull */
  estimatedPassedIndex(trip) {
    const minutes = this.serviceMinutes(trip);
    if (minutes === null) return null;
    const delay = (this.controller && this.controller.calculateDelay({ tripId: trip.trip_id }, trip)) || 0;
    const current = minutes - delay;
    const passed = this.stopTimesOf(trip.trip_id).filter(row => {
      const [hour, minute] = row.departure_time.split(':').map(Number);
      return hour * 60 + minute <= current;
    }).length - 1;
    return passed >= 0 ? passed : null;
  }

  /** 便の運行状況と、指定した停留所から見て何停前にいるか */
  describeTrip(tripId, stopNameToBoard) {
    const vehicle = this.vehicles.find(({ trip }) => trip.trip_id === tripId);
    if (!vehicle) return null;
    const { t, stopName } = ViewUtils;
    const passed = this.passedIndex(vehicle);
    const stops = this.controller.getStopTimesForTrip(tripId).map(row => this.stopById.get(row.stop_id));
    const target = stops.findIndex(stop => stop && stop.stop_name === stopNameToBoard);
    let position = '';
    if (passed !== null && passed >= 0 && target >= 0) {
      const remaining = target - passed;
      if (remaining > 0) position = t('live.stops_before', { count: remaining, name: stopName(this.stopGroups.toGroup(stops[passed].stop_name)) });
      else {
        position = t(remaining === 0 && this.isStopped(vehicle) ? 'live.at_stop' : 'live.passed');
      }
    }
    return { state: vehicle.status.state, message: vehicle.status.message, position };
  }

  /** 追跡中の便の停留所を通過順に表示する */
  renderTrip() {
    this.tripPanel.hidden = !this.tracking;
    this.list.hidden = Boolean(this.tracking);
    this.status.hidden = Boolean(this.tracking);
    if (!this.tracking) {
      this.tripPanel.replaceChildren();
      return;
    }
    const { h, t, routeName, stopName } = ViewUtils;
    const { tripId, from, to } = this.tracking;
    const trip = this.tripById.get(tripId);
    const route = this.routeById.get(trip.route_id);
    const vehicle = this.vehicles.find(item => item.trip.trip_id === tripId);
    const live = this.describeTrip(tripId, from);
    const rows = this.stopTimesOf(tripId);
    const ended = !vehicle && this.hasEnded(trip);
    let passed = vehicle ? this.passedIndex(vehicle) : null;
    if (ended) passed = rows.length - 1;
    const estimated = passed === null;
    if (estimated) passed = this.estimatedPassedIndex(trip);
    // バスのアイコンは、停車中なら停留所の上、走行中なら次の停留所との間に置く
    const atStop = passed !== null && (passed < 0 || passed === rows.length - 1 || (!estimated && this.isStopped(vehicle)));
    const busIndex = passed === null || ended ? -1 : Math.max(0, atStop ? passed : passed + 1);
    const names = rows.map(row => (this.stopById.get(row.stop_id) || {}).stop_name || '');
    const fromIndex = names.indexOf(from);
    const toIndex = names.indexOf(to, fromIndex + 1);
    const time = this.updatedAt && window.timeUtils.formatTime(this.updatedAt.getHours(), this.updatedAt.getMinutes());

    ViewUtils.rerender(this.tripPanel, [
      h('div.route-detail-head', { color: this.colors.get(trip.route_id) },
        h('span.route-swatch', { 'aria-hidden': 'true' }),
        h('h3', {}, routeName(route.route_long_name)),
        h('button.text-button', { onclick: () => window.appShell.navigate('live') }, t('live.stop_tracking'))),
      h(`p.result-status${live ? `.is-${live.state}` : ''}`, { role: 'status' },
        live ? h('strong', {}, live.message) : t(ended ? 'vehicle.status_after_end' : 'live.no_position'),
        live && live.position ? ` ${live.position}` : null,
        live && time ? `（${t('live.updated', { time })}）` : null,
        estimated && passed !== null && h('small', {}, t('live.estimated'))),
      this.reminder.render({ trip, rows, fromIndex, toIndex, names, route, stopById: this.stopById, passed, tracked: !estimated }),
      h('ol.stop-line.trip-stops', { color: this.colors.get(trip.route_id) }, rows.map((row, index) => {
        const classes = [
          passed !== null && index <= passed ? 'is-passed' : '',
          passed !== null && index === passed + 1 ? 'is-next' : '',
          atStop && !ended && index === passed ? 'is-stopped' : '',
          index === fromIndex || index === toIndex ? 'is-mine' : ''
        ].filter(Boolean).join(' ');
        return h('li', { class: classes || null },
          index === busIndex && this.busIcon(atStop, estimated),
          h('span', {}, stopName(index === fromIndex || index === toIndex
            ? names[index] : this.stopGroups.toGroup(names[index])),
            index === fromIndex && h('b.stop-tag', {}, t('search.departure_stop')),
            index === toIndex && h('b.stop-tag', {}, t('search.arrival_stop'))),
          h('time', {}, row.departure_time.slice(0, 5)));
      }))
    ]);
  }

  /** 停留所の線の上に置く、バスの現在地 */
  busIcon(atStop, estimated) {
    const icon = ViewUtils.h(`span.trip-bus${atStop ? '.is-at-stop' : ''}${estimated ? '.is-estimated' : ''}`, {
      role: 'img', 'aria-label': ViewUtils.t(estimated ? 'live.bus_estimated' : 'live.bus_here')
    });
    icon.innerHTML = LiveView.BUS_SVG;
    return icon;
  }

  /** 便の停車時刻。リアルタイム情報が使えない場合もダイヤは表示する */
  stopTimesOf(tripId) {
    if (this.controller) return this.controller.getStopTimesForTrip(tripId);
    return this.dataLoader.stopTimes
      .filter(row => row.trip_id === tripId)
      .sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence));
  }

  render() {
    this.renderFilters();
    this.renderMarkers();
    this.renderList();
    this.renderTrip();
    if (window.searchView) window.searchView.refreshStatuses();
    if (this.routeLine) this.routeLine.setStyle({ color: this.colors.get(this.filter.routeId) });
    if (window.stopListView) window.stopListView.refresh();
    if (window.favoritesView && window.appShell.current === 'favorites') window.favoritesView.render();
  }

  renderFilters() {
    const { h, t, routeName } = ViewUtils;
    // 走行中の路線と、選択中の路線だけを選択肢にする
    const counts = new Map();
    this.vehicles.forEach(({ trip }) => counts.set(trip.route_id, (counts.get(trip.route_id) || 0) + 1));
    if (this.filter.routeId && !counts.has(this.filter.routeId)) counts.set(this.filter.routeId, 0);
    this.routeSelect.replaceChildren(
      h('option', { value: '' }, t('live.all_routes')),
      ...Array.from(counts, ([id, count]) =>
        h('option', { value: id }, `${routeName(this.routeById.get(id).route_long_name)} (${count})`))
    );
    this.routeSelect.value = this.filter.routeId;
    this.favoritesToggle.setAttribute('aria-pressed', String(this.filter.favoritesOnly));
    this.stopsButton.hidden = !this.filter.routeId;
  }

  renderMarkers() {
    if (!this.map) return;
    const visible = new Set(this.visibleVehicles().map(({ trip }) => trip.trip_id));
    this.vehicles.forEach(({ trip, status }) => {
      const marker = window.liveMapController.vehicleMarkers.get(trip.trip_id);
      if (!marker) return;
      const color = this.colors.get(trip.route_id);
      const key = `${color}|${status.state}`;
      if (marker.liveIconKey !== key) {
        marker.liveIconKey = key;
        marker.setIcon(L.divIcon({
          className: `bus-marker${status.state === 'delayed' ? ' is-delayed' : ''}`,
          html: `<span style="background:${color};color:${RouteColors.textOn(color)}">${LiveView.BUS_SVG}</span>`,
          iconSize: [32, 32], iconAnchor: [16, 16], popupAnchor: [0, -16]
        }));
      }
      if (visible.has(trip.trip_id)) marker.addTo(this.map);
      else marker.remove();
    });
  }

  renderList() {
    const { h, t, routeName, routeStar } = ViewUtils;
    const visible = this.visibleVehicles();
    if (this.unavailable) this.status.textContent = t('live.unavailable');
    else if (!this.updatedAt) this.status.textContent = t('live.loading');
    else {
      const time = window.timeUtils.formatTime(this.updatedAt.getHours(), this.updatedAt.getMinutes());
      const summary = visible.length > 0 ? t('live.count', { count: visible.length })
        : t(this.filter.favoritesOnly ? 'live.no_favorites' : 'live.none');
      this.status.textContent = `${summary}（${t('live.updated', { time })}）`;
    }

    const sorted = visible.slice().sort((a, b) =>
      Number(window.favorites.hasRoute(b.trip.route_id)) - Number(window.favorites.hasRoute(a.trip.route_id)) ||
      a.trip.route_id.localeCompare(b.trip.route_id, 'ja'));
    ViewUtils.rerender(this.list, sorted.map(vehicle => {
      const { trip, route, status } = vehicle;
      const stop = this.currentStop(vehicle);
      return h('li.route-row', { color: this.colors.get(trip.route_id) },
        h('button.route-row-main', { onclick: () => this.focusVehicle(vehicle) },
          h('span.route-swatch', { 'aria-hidden': 'true' }),
          h('span', {},
            h('span.route-row-name', {}, routeName(route.route_long_name)),
            trip.trip_headsign && h('small', {}, t('results.bound_for', { name: ViewUtils.headsign(trip.trip_headsign) })),
            h('small', {},
              h(`span.live-state.is-${status.state}`, {}, status.message),
              stop && ` ${t('live.near', { name: stop })}`))),
        routeStar(trip.route_id, route.route_long_name));
    }));
  }

  focusVehicle({ trip, position }) {
    const marker = window.liveMapController.vehicleMarkers.get(trip.trip_id);
    if (!marker) return;
    window.scrollTo(0, 0);
    this.map.setView([position.latitude, position.longitude], Math.max(this.map.getZoom(), 15));
    marker.openPopup();
  }

  countRunning(routeId) {
    return this.updatedAt && !this.unavailable
      ? this.vehicles.filter(({ trip }) => trip.route_id === routeId).length
      : null;
  }

  /** 運行情報があることを、どの画面でも分かるようにする */
  renderAlertBanner() {
    const count = document.querySelectorAll('#realtime-alerts-host .alert-card').length;
    this.banner.hidden = count === 0;
    const text = ViewUtils.t('live.alerts', { count });
    // 翻訳データがまだない（または読み込めなかった）ときは、キー名を見せずに日本語で表示する
    this.banner.textContent = text === 'live.alerts' ? `運行情報が${count}件あります` : text;
  }
}

LiveView.BUS_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M5 4h14a2 2 0 0 1 2 2v11a2 2 0 0 1-1 1.7V21h-3v-2H7v2H4v-2.3A2 2 0 0 1 3 17V6a2 2 0 0 1 2-2Zm0 3v5h14V7H5Zm2 7.5a1.5 1.5 0 1 0 0 .01Zm11.5 0a1.5 1.5 0 1 0 0 .01Z"/></svg>';

window.LiveView = LiveView;
