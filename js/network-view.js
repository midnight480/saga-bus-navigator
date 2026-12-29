/**
 * NetworkView - 路線図画面
 * 全路線を色分けして描き、事業者・キーワード・お気に入りで絞り込む。
 */
class NetworkView {
  constructor(context) {
    Object.assign(this, context);
    this.map = null;
    this.network = null;
    this.layers = new Map(); // routeId -> L.polyline
    this.filter = { operator: '', query: '', favoritesOnly: false };
    this.colorMode = 'route';
    this.selectedId = null;
    this.stopById = new Map(this.dataLoader.gtfsStops.map(stop => [stop.stop_id, stop]));

    this.list = document.getElementById('network-list');
    this.detail = document.getElementById('network-detail');
    this.status = document.getElementById('network-status');
    this.operators = document.getElementById('network-operators');
    this.favoritesToggle = document.getElementById('network-favorites');

    document.getElementById('network-query').addEventListener('input', event => {
      this.filter.query = event.target.value.trim().toLowerCase();
      this.update();
    });
    this.favoritesToggle.addEventListener('click', () => {
      this.filter.favoritesOnly = !this.filter.favoritesOnly;
      this.update({ fit: true });
    });
    document.querySelectorAll('#network-color-mode button').forEach(button => {
      button.addEventListener('click', () => {
        this.colorMode = button.dataset.mode;
        this.update();
      });
    });
    document.getElementById('network-fit').addEventListener('click', () => this.fit());
    ['favoritesChanged', 'routeColorsChanged', 'languageChanged'].forEach(name => {
      window.addEventListener(name, () => {
        if (this.network) this.update();
      });
    });
  }

  async show(params) {
    const requested = params.get('route');
    if (!this.map) {
      this.map = ViewUtils.createQuietMap('network-map');
      this.stopLayer = L.layerGroup().addTo(this.map);
      this.map.on('click', event => this.handleMapClick(event));
    }
    this.map.invalidateSize();
    if (!this.network) {
      this.status.textContent = ViewUtils.t('network.loading');
      try {
        this.network = await RouteNetwork.load(this.dataLoader);
      } catch (error) {
        console.error('[NetworkView] 路線図の読み込みに失敗しました:', error);
        this.status.textContent = ViewUtils.t('network.load_failed');
        return;
      }
      this.prepare();
      this.update({ fit: !requested });
    }
    if (requested) this.select(requested, { fit: true });
    else if (this.selectedId) this.select(null);
  }

  prepare() {
    this.network.forEach(route => {
      // 停留所名でも絞り込めるように、検索用の文字列を作っておく
      const stops = [...route.stopIds, ...route.otherStopIds]
        .map(id => this.stopById.get(id))
        .filter(Boolean);
      route.stopNames = Array.from(new Set(stops.map(stop => this.stopGroups.toGroup(stop.stop_name))));
      route.bounds = L.latLngBounds(route.lines.flat());
      // 県外へ向かう高速バスは、全体表示の範囲計算から外す
      route.isLongDistance = route.bounds.getNorthEast().distanceTo(route.bounds.getSouthWest()) > 100000;
      this.layers.set(route.id, L.polyline(route.lines, { interactive: false, lineJoin: 'round' }));
    });
  }

  visibleRoutes() {
    const { operator, query, favoritesOnly } = this.filter;
    return this.network.filter(route =>
      (!operator || route.operator === operator) &&
      (!favoritesOnly || window.favorites.hasRoute(route.id)) &&
      (!query ||
        route.name.toLowerCase().includes(query) ||
        ViewUtils.routeName(route.name).toLowerCase().includes(query) ||
        route.stopNames.some(name =>
          name.toLowerCase().includes(query) || ViewUtils.stopName(name).toLowerCase().includes(query))));
  }

  colorOf(routeId) {
    return this.colorMode === 'operator' ? this.colors.getByOperator(routeId) : this.colors.get(routeId);
  }

  update({ fit = false } = {}) {
    if (!this.network) return;
    const visible = this.visibleRoutes();
    if (this.selectedId && !visible.some(route => route.id === this.selectedId)) this.selectedId = null;
    this.renderFilters();
    this.renderMap(visible);
    this.renderList(visible);
    this.renderDetail();
    if (fit) this.fit();
  }

  renderFilters() {
    const { h, t } = ViewUtils;
    const operators = Array.from(new Set(this.network.map(route => route.operator)));
    ViewUtils.rerender(this.operators, ['', ...operators].map(name => h('button.chip', {
      'aria-pressed': String(this.filter.operator === name),
      onclick: () => {
        this.filter.operator = name;
        this.update({ fit: true });
      }
    }, name ? ViewUtils.operatorName(name).replace('株式会社', '') : t('network.all_operators'))));
    this.favoritesToggle.setAttribute('aria-pressed', String(this.filter.favoritesOnly));
    document.querySelectorAll('#network-color-mode button').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.mode === this.colorMode));
    });
  }

  renderMap(visible) {
    const ids = new Set(visible.map(route => route.id));
    this.layers.forEach((layer, id) => {
      if (!ids.has(id)) {
        layer.remove();
        return;
      }
      const dimmed = this.selectedId && this.selectedId !== id;
      layer.setStyle({
        color: this.colorOf(id),
        weight: id === this.selectedId ? 7 : 3.5,
        opacity: dimmed ? 0.15 : 0.9
      });
      layer.addTo(this.map);
    });

    this.stopLayer.clearLayers();
    if (!this.selectedId) return;
    this.layers.get(this.selectedId).bringToFront();
    const route = this.network.find(item => item.id === this.selectedId);
    [...route.stopIds, ...route.otherStopIds].forEach(id => {
      const stop = this.stopById.get(id);
      if (!stop) return;
      L.circleMarker([Number(stop.stop_lat), Number(stop.stop_lon)], {
        radius: 5, color: this.colorOf(route.id), weight: 2.5, fillColor: '#ffffff', fillOpacity: 1,
        bubblingMouseEvents: false
      })
        .bindTooltip(ViewUtils.stopName(this.stopGroups.toGroup(stop.stop_name)))
        .bindPopup(() => this.createStopPopup(stop))
        .addTo(this.stopLayer);
    });
  }

  createStopPopup(stop) {
    const { h, t, stopName } = ViewUtils;
    const group = this.stopGroups.toGroup(stop.stop_name);
    const useAs = (from, to) => {
      window.searchView.setTrip(from, to);
      window.appShell.navigate('search');
    };
    return h('div.stop-popup', {},
      h('strong', {}, stopName(stop.stop_name)),
      h('button', { onclick: () => useAs(group, null) }, t('network.ride_from')),
      h('button', { onclick: () => useAs(null, group) }, t('network.ride_to')),
      h('button', { onclick: () => window.mapController.showTimetable(stop.stop_id) }, t('map.view_timetable')));
  }

  renderList(visible) {
    const { h, t, routeName, routeStar } = ViewUtils;
    this.status.textContent = visible.length === 0
      ? t(this.filter.favoritesOnly ? 'network.no_favorites' : 'network.no_match')
      : t('network.count', { count: visible.length });
    const sorted = visible.slice().sort((a, b) =>
      Number(window.favorites.hasRoute(b.id)) - Number(window.favorites.hasRoute(a.id)));
    ViewUtils.rerender(this.list, sorted.map(route =>
      h('li.route-row', { color: this.colorOf(route.id) },
        h('button.route-row-main', {
          'aria-pressed': String(this.selectedId === route.id),
          onclick: () => this.select(this.selectedId === route.id ? null : route.id, { fit: true })
        },
        h('span.route-swatch', { 'aria-hidden': 'true' }),
        h('span', {}, h('span.route-row-name', {}, routeName(route.name)), h('small', {}, ViewUtils.operatorName(route.operator)))),
        routeStar(route.id, route.name))));
  }

  renderDetail() {
    const { h, t, routeName, stopName, routeStar } = ViewUtils;
    const route = this.network.find(item => item.id === this.selectedId);
    this.detail.hidden = !route;
    if (!route) {
      this.detail.replaceChildren();
      return;
    }
    const names = route.stopIds
      .map(id => this.stopById.get(id))
      .filter(Boolean)
      .map(stop => stopName(this.stopGroups.toGroup(stop.stop_name)));

    ViewUtils.rerender(this.detail, [
      h('div.route-detail-head', { color: this.colorOf(route.id) },
        h('span.route-swatch', { 'aria-hidden': 'true' }),
        h('h3', {}, routeName(route.name)),
        routeStar(route.id, route.name),
        h('button.icon-button', { 'aria-label': t('network.close_detail'), onclick: () => this.select(null) }, '×')),
      h('p.route-detail-meta', {}, ViewUtils.operatorName(route.operator)),
      h('div.route-detail-actions', {},
        h('button.secondary-button', { onclick: () => window.appShell.navigate('stops', { route: route.id }) }, t('stops.title')),
        h('button.secondary-button', { onclick: () => window.appShell.navigate('live', { route: route.id }) }, t('network.show_live')),
        h('label.color-picker', {}, t('network.change_color'),
          h('input', {
            type: 'color', value: this.colors.get(route.id),
            onchange: event => {
              this.colorMode = 'route';
              this.colors.set(route.id, event.target.value);
            }
          })),
        this.colors.isCustom(route.id) &&
          h('button.text-button', { onclick: () => this.colors.set(route.id, null) }, t('network.reset_color'))),
      h('details', {},
        h('summary', {}, t('network.stops', { count: names.length })),
        h('ol.stop-line', { color: this.colorOf(route.id) }, names.map(name => h('li', {}, name))))
    ]);
  }

  select(routeId, { fit = false } = {}) {
    const route = routeId && this.network.find(item => item.id === routeId);
    if (route && !this.visibleRoutes().includes(route)) {
      // 絞り込みで隠れている路線が指定された場合は、絞り込みを解除して見せる
      this.filter = { operator: '', query: '', favoritesOnly: false };
      document.getElementById('network-query').value = '';
    }
    this.selectedId = route ? route.id : null;
    this.map.closePopup();
    this.update();
    if (!route) return;
    // 一覧の下の方で選んでも、地図と詳細が見えるようにする
    window.scrollTo(0, 0);
    this.detail.parentElement.scrollTop = 0;
    if (fit) this.map.fitBounds(route.bounds, { padding: [30, 30] });
  }

  fit() {
    const visible = this.visibleRoutes();
    if (visible.length === 0) return;
    const local = visible.filter(route => !route.isLongDistance);
    const bounds = L.latLngBounds([]);
    (local.length > 0 ? local : visible).forEach(route => bounds.extend(route.bounds));
    this.map.fitBounds(bounds, { padding: [16, 16] });
  }

  /** クリック位置の近くを通る路線を探す。重なっている場合は一覧から選んでもらう */
  handleMapClick(event) {
    if (!this.network) return;
    const { h, t, routeName } = ViewUtils;
    const point = this.map.latLngToLayerPoint(event.latlng);
    const target = [point.x, point.y];
    const near = this.visibleRoutes().filter(route => route.lines.some(line => {
      let previous = null;
      return line.some(position => {
        const p = this.map.latLngToLayerPoint(position);
        const current = [p.x, p.y];
        const hit = previous && RouteNetwork.distanceToSegment(target, previous, current) <= 10;
        previous = current;
        return hit;
      });
    }));
    if (near.length === 0) this.select(null);
    else if (near.length === 1) this.select(near[0].id);
    else {
      L.popup({ maxHeight: 240 })
        .setLatLng(event.latlng)
        .setContent(h('div.route-chooser', {},
          h('strong', {}, t('network.routes_here', { count: near.length })),
          near.map(route => h('button', { color: this.colorOf(route.id), onclick: () => this.select(route.id) },
            h('span.route-swatch', { 'aria-hidden': 'true' }), routeName(route.name)))))
        .openOn(this.map);
    }
  }
}

window.NetworkView = NetworkView;
