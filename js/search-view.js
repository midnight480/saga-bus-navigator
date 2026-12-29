/**
 * SearchView - 経路検索画面
 * 検索そのものはUIController/SearchControllerが行い、ここでは入れ替え・お気に入り区間・
 * 結果のかんたん表示・地図の開閉を担当する。
 */
class SearchView {
  constructor({ colors, dataLoader, stopGroups }) {
    this.colors = colors;
    this.dataLoader = dataLoader;
    this.stopGroups = stopGroups;
    this.MODE_KEY = 'resultMode';
    this.lastResults = null;
    this.openedForSelection = false;
    this.section = document.querySelector('.view[data-view="search"]');
    this.results = document.getElementById('results-container');
    this.quick = document.getElementById('quick-trips');
    this.saveTrip = document.getElementById('save-trip');
    this.nearest = document.getElementById('nearest-stops');
    this.conditions = document.getElementById('search-conditions');
    this.tripBar = document.getElementById('results-trip');
    this.picker = new StopPicker({ stopGroups });

    document.getElementById('swap-stops').addEventListener('click', () => this.swap());
    document.getElementById('toggle-map').addEventListener('click', () => {
      this.setMapOpen(!this.section.classList.contains('is-map-open'));
    });
    this.saveTrip.addEventListener('click', () => {
      const { from, to } = this.selected();
      window.favorites.toggleTrip(from, to);
    });
    document.querySelectorAll('#result-mode button').forEach(button => {
      button.addEventListener('click', () => this.setMode(button.dataset.mode));
    });

    this.tripBar.addEventListener('click', () => window.appShell.navigate('search'));
    document.getElementById('conditions-done').addEventListener('click', () => { this.conditions.open = false; });
    document.getElementById('map-select-cancel').addEventListener('click', () => {
      window.uiController.stopMapSelection();
      this.closeMapAfterSelection();
    });
    document.getElementById('nearest-stops-button').addEventListener('click', () => this.findNearest());
    this.conditions.addEventListener('change', () => this.renderConditions());
    this.conditions.addEventListener('input', () => this.renderConditions());

    window.addEventListener('searchStopsChanged', () => this.renderSaveTrip());
    window.addEventListener('favoritesChanged', () => {
      this.render();
      this.refreshResults();
    });
    window.addEventListener('languageChanged', () => {
      this.render();
      this.renderTripBar();
      this.refreshResults();
    });
    window.addEventListener('routeColorsChanged', () => this.refreshResults());

    let mode = null;
    try {
      mode = localStorage.getItem(this.MODE_KEY);
    } catch (error) {
      // 保存できない環境では既定の表示を使う
    }
    this.setMode(mode === 'detail' ? 'detail' : 'simple');
    this.render();
  }

  /** スマートフォンでは、検索結果を入力欄とは別の画面として見せる（#/search?view=results） */
  show(params) {
    const results = Boolean(params && params.get('view') === 'results' && this.lastResults);
    const changed = this.section.classList.contains('is-results') !== results;
    this.section.classList.toggle('is-results', results);
    if (changed && this.picker.mobile.matches) window.scrollTo(0, 0);
    this.render();
    if (window.mapController && window.mapController.map) window.mapController.map.invalidateSize();
  }

  selected() {
    const ui = window.uiController;
    return { from: ui.selectedDepartureStop, to: ui.selectedArrivalStop };
  }

  /** 区間を設定する。runがtrueの場合はそのまま検索する */
  setTrip(from, to, run = false) {
    const ui = window.uiController;
    ui.clearError();
    if (from) ui.selectBusStop(from, 'departure');
    if (to) ui.selectBusStop(to, 'arrival');
    const now = this.selected();
    if (run && now.from === from && now.to === to) ui.executeSearch();
  }

  swap() {
    const ui = window.uiController;
    const { from, to } = this.selected();
    // スマートフォンでは結果が別画面なので、入れ替えただけでは検索しない
    const hadResults = !this.picker.mobile.matches && Boolean(this.results.querySelector('.result-item'));
    ui.selectedDepartureStop = null;
    ui.selectedArrivalStop = null;
    ui.departureInput.value = '';
    ui.arrivalInput.value = '';
    this.setTrip(to, from, hadResults && Boolean(from && to));
    ui.updateSearchButton();
  }

  render() {
    const { h, t, stopName } = ViewUtils;
    const trips = window.favorites.getTrips();
    this.quick.hidden = trips.length === 0;
    ViewUtils.rerender(this.quick, [
      h('span.quick-label', {}, t('favorites.trips')),
      ...trips.map(trip => h('button.chip', {
        onclick: () => this.setTrip(trip.from, trip.to, true)
      }, `${stopName(trip.from)} → ${stopName(trip.to)}`))
    ]);
    this.renderSaveTrip();
    this.renderConditions();
  }

  /** 折りたたんだ条件欄に、選択中の内容を表示する */
  renderConditions() {
    const text = name => {
      const input = this.conditions.querySelector(`input[name="${name}"]:checked`);
      return input ? input.parentElement.textContent.trim() : '';
    };
    const option = this.conditions.querySelector('input[name="time-option"]:checked');
    const hour = document.getElementById('time-hour').value;
    const minute = document.getElementById('time-minute').value;
    const time = option && option.value.endsWith('-time') && hour !== '' && minute !== ''
      ? ` ${hour}:${minute.padStart(2, '0')}` : '';
    const isAuto = this.conditions.querySelector('input[name="weekday-option"]:checked')?.value === 'auto';
    document.getElementById('conditions-summary').textContent =
      `${text('time-option')}${time}${isAuto ? '' : `・${text('weekday-option')}`}`;
  }

  /** 現在地に近い停留所を5か所まで表示する。一番近い停留所はそのまま選ぶ */
  async findNearest() {
    const { h, t, stopName } = ViewUtils;
    this.nearest.hidden = false;
    this.nearest.textContent = t('search.nearest_loading');
    try {
      const { coords } = await window.mapController.getCurrentPosition();
      const here = L.latLng(coords.latitude, coords.longitude);
      const distances = new Map();
      this.dataLoader.gtfsStops.forEach(stop => {
        const name = this.stopGroups.toGroup(stop.stop_name);
        const distance = here.distanceTo([Number(stop.stop_lat), Number(stop.stop_lon)]);
        if (this.stopGroups.has(name) && !(distances.get(name) <= distance)) distances.set(name, distance);
      });
      const nearest = Array.from(distances).sort((a, b) => a[1] - b[1]).slice(0, 5);
      this.setTrip(nearest[0][0], null);
      this.nearest.replaceChildren(...nearest.map(([name, distance]) => h('button.chip', {
        onclick: () => {
          this.setTrip(name, null);
          this.nearest.hidden = true;
        }
      }, `${stopName(name)} ${distance < 1000 ? `${Math.round(distance / 10) * 10}m` : `${(distance / 1000).toFixed(1)}km`}`)));
    } catch (error) {
      this.nearest.textContent = t('search.nearest_failed');
    }
  }

  renderSaveTrip() {
    if (!window.uiController) return;
    const { from, to } = this.selected();
    this.saveTrip.hidden = !(from && to && from !== to);
    if (this.saveTrip.hidden) return;
    const registered = window.favorites.hasTrip(from, to);
    this.saveTrip.setAttribute('aria-pressed', String(registered));
    this.saveTrip.textContent = `${registered ? '★' : '☆'} ${ViewUtils.t(registered ? 'favorites.trip_saved' : 'favorites.save_trip')}`;
  }

  /** かんたん表示(simple) / くわしく表示(detail) */
  setMode(mode) {
    this.results.classList.toggle('is-simple', mode === 'simple');
    document.querySelectorAll('#result-mode button').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    });
    try {
      localStorage.setItem(this.MODE_KEY, mode);
    } catch (error) {
      // 保存できなくても表示は切り替わる
    }
  }

  onResultsDisplayed(results) {
    const isNewSearch = this.lastResults !== results;
    this.lastResults = results;
    this.nearest.hidden = true;
    document.getElementById('result-mode').hidden = results.length === 0;
    if (!isNewSearch) return;
    this.trip = this.selected();
    this.picker.remember(this.trip.from, this.trip.to);
    this.renderTripBar();
    if (this.picker.mobile.matches) window.appShell.navigate('search', { view: 'results' });
    else this.results.closest('.results-section').scrollIntoView({ block: 'nearest' });
  }

  /** 検索結果の上に出す「いつ・どこからどこまで」。押すと検索条件に戻る */
  renderTripBar() {
    if (!this.trip) return;
    const { h, t, stopName } = ViewUtils;
    this.tripBar.setAttribute('aria-label', t('results.change_trip'));
    this.tripBar.replaceChildren(
      h('span.trip-when', {}, document.getElementById('conditions-summary').textContent),
      h('span.trip-stops-text', {}, h('span', {}, stopName(this.trip.from)), h('span', {}, `→ ${stopName(this.trip.to)}`)));
  }

  /** お気に入りや色、言語の変更を表示中の結果に反映する */
  refreshResults() {
    if (!this.results.querySelector('.result-item') || !this.lastResults) return;
    const open = Array.from(this.results.querySelectorAll('.result-item'), item => item.classList.contains('is-open'));
    window.uiController.displaySearchResults(this.lastResults);
    this.results.querySelectorAll('.result-item').forEach((item, index) => {
      if (open[index]) this.toggleDetails(item);
    });
  }

  /** 出発までの分数。「今すぐ」の検索で60分以内の場合だけ返す */
  minutesUntil(result) {
    const ui = window.uiController;
    if (ui.selectedTimeOption !== 'now' || ui.selectedWeekdayOption !== 'auto') return null;
    const now = new Date();
    const minutes = result.departureHour * 60 + result.departureMinute - now.getHours() * 60 - now.getMinutes();
    return minutes >= 0 && minutes <= 60 ? minutes : null;
  }

  toggleDetails(item) {
    const open = item.classList.toggle('is-open');
    const button = item.querySelector('.result-toggle');
    button.setAttribute('aria-expanded', String(open));
    button.textContent = ViewUtils.t(open ? 'results.close_detail' : 'results.open_detail');
  }

  /** 検索結果1件の要約（かんたん表示で見える部分） */
  createResultSummary(result, item) {
    const { h, t, stopName, routeName, routeStar } = ViewUtils;
    const routeId = result.routeNumber;
    const color = this.colors.get(routeId);
    const wait = this.minutesUntil(result);
    const facts = [
      `${result.duration}${t('results.minutes')}`,
      result.adultFare !== null && result.adultFare !== undefined ? `${result.adultFare}${t('results.yen')}` : null
    ].filter(Boolean).join('・');

    const status = h('p.result-status', { 'data-trip-id': result.tripId, 'data-stop': result.departureStop, hidden: true });
    this.fillStatus(status);
    const point = (time, stop) => h('div.result-point', {}, h('strong', {}, time), h('span', {}, stopName(stop)));

    return h('div.result-summary', {},
      h('div.result-line', {},
        h('span.route-badge', { style: `background:${color};color:${RouteColors.textOn(color)}` }, routeName(result.routeName)),
        result.tripHeadsign && h('span.result-bound', {}, t('results.bound_for', { name: ViewUtils.headsign(result.tripHeadsign) })),
        routeId && routeStar(routeId, result.routeName)),
      status,
      h('div.result-points', {},
        point(result.departureTime, result.departureStop),
        h('span.result-points-arrow', { 'aria-hidden': 'true' }),
        point(result.arrivalTime, result.arrivalStop)),
      h('div.result-foot', {},
        h('span', {}, facts),
        wait !== null && h('strong.result-wait', {}, wait === 0 ? t('results.departing_now') : t('results.in_minutes', { minutes: wait })),
        h('button.secondary-button.track-button', {
          onclick: () => window.appShell.navigate('live', { trip: result.tripId, from: result.departureStop, to: result.arrivalStop })
        }, t('live.track')),
        h('button.text-button.result-toggle', { 'aria-expanded': 'false', onclick: () => this.toggleDetails(item) }, t('results.open_detail'))));
  }

  /** 走行中のバスの場合だけ、遅れと「○停前」を表示する */
  fillStatus(element) {
    const ui = window.uiController;
    const live = ui.selectedWeekdayOption === 'auto' && window.liveView
      ? window.liveView.describeTrip(element.dataset.tripId, element.dataset.stop) : null;
    element.hidden = !live;
    if (!live) return;
    element.className = `result-status is-${live.state}`;
    element.replaceChildren(ViewUtils.h('strong', {}, live.message), live.position ? ` ${live.position}` : '');
  }

  refreshStatuses() {
    this.results.querySelectorAll('.result-status').forEach(element => this.fillStatus(element));
  }

  /** 検索画面を表示して地図を開く */
  openMap() {
    const { currentMapSelectionType: type, isMapSelectionActive } = window.uiController;
    if (window.appShell.current !== 'search') window.appShell.navigate('search');
    this.section.hidden = false; // hashchangeは非同期のため、地図の大きさを測れるよう先に表示する
    this.openedForSelection = window.uiController.isMapSelectionActive;
    this.section.classList.toggle('is-selecting-map', isMapSelectionActive);
    if (isMapSelectionActive) document.getElementById('map-select-title').textContent = ViewUtils.t(`picker.title_${type}`);
    this.setMapOpen(true);
  }

  setMapOpen(open) {
    this.section.classList.toggle('is-map-open', open);
    document.getElementById('toggle-map').setAttribute('aria-expanded', String(open));
    // 入力欄にフォーカスが残っていると、iPhoneの入力バーが地図に重なる
    if (open && document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    if (open && window.mapController.map) window.mapController.map.invalidateSize();
  }

  /** 停留所を選ぶために開いた地図は、選び終わったら閉じる */
  closeMapAfterSelection() {
    this.section.classList.remove('is-selecting-map');
    if (this.openedForSelection) this.setMapOpen(false);
    this.openedForSelection = false;
  }
}

window.SearchView = SearchView;
