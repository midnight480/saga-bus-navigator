/**
 * FavoritesView - お気に入り画面（よく使う区間の次のバスと、よく乗る路線）
 */
class FavoritesView {
  constructor(context) {
    Object.assign(this, context);
    this.trips = document.getElementById('favorite-trips');
    this.routes = document.getElementById('favorite-routes');
    this.weekdayType = null;
    ['favoritesChanged', 'routeColorsChanged', 'languageChanged'].forEach(name => {
      window.addEventListener(name, () => {
        if (window.appShell.current === 'favorites') this.render();
      });
    });
  }

  async show(params) {
    if (params.has('restore')) window.favoritesBackupView.offerRestore(params.get('restore'));
    this.render();
    this.weekdayType = await window.timeUtils.getWeekdayType(new Date());
    this.render();
  }

  nextBuses(trip) {
    if (!this.weekdayType) return [];
    const now = new Date();
    return window.searchController.searchDirectTrips(
      trip.from, trip.to,
      { type: 'now', hour: now.getHours(), minute: now.getMinutes() },
      this.weekdayType,
      window.serviceCalendar ? window.serviceCalendar.activeServices(now) : null
    ).slice(0, 3);
  }

  render() {
    this.renderTrips();
    this.renderRoutes();
  }

  renderTrips() {
    const { h, t, stopName } = ViewUtils;
    const trips = window.favorites.getTrips();
    if (trips.length === 0) {
      ViewUtils.rerender(this.trips, [
        h('p.empty-note', {}, t('favorites.trips_empty')),
        h('a.secondary-button', { href: '#/search' }, t('favorites.go_search'))
      ]);
      return;
    }
    ViewUtils.rerender(this.trips, trips.map(trip => {
      const label = `${stopName(trip.from)} → ${stopName(trip.to)}`;
      const buses = this.nextBuses(trip);
      return h('article.favorite-card', {},
        h('div.favorite-card-head', {},
          h('h3', {}, label),
          ViewUtils.starButton(true, label, () => window.favorites.toggleTrip(trip.from, trip.to))),
        this.weekdayType && (buses.length > 0
          ? h('ul.next-buses', {}, buses.map(bus => {
            const color = this.colors.get(bus.routeNumber);
            return h('li', {},
              h('strong', {}, bus.departureTime),
              h('span', {}, `→ ${bus.arrivalTime}`),
              h('span.route-badge', { style: `background:${color};color:${RouteColors.textOn(color)}` },
                ViewUtils.routeName(bus.routeName)));
          }))
          : h('p.empty-note', {}, t('favorites.no_more_buses'))),
        h('button.secondary-button', {
          onclick: () => {
            window.appShell.navigate('search');
            window.searchView.setTrip(trip.from, trip.to, true);
          }
        }, t('favorites.search_trip')));
    }));
  }

  renderRoutes() {
    const { h, t, routeName, routeStar } = ViewUtils;
    // ダイヤ改正で廃止された路線は表示しない（登録は残す）
    const routes = window.favorites.getRoutes().map(id => this.routeById.get(id)).filter(Boolean);
    if (routes.length === 0) {
      ViewUtils.rerender(this.routes, [
        h('p.empty-note', {}, t('favorites.routes_empty')),
        h('a.secondary-button', { href: '#/routes' }, t('favorites.go_routes'))
      ]);
      return;
    }
    ViewUtils.rerender(this.routes, routes.map(route => {
      const running = window.liveView.countRunning(route.route_id);
      return h('article.favorite-card', { color: this.colors.get(route.route_id) },
        h('div.favorite-card-head', {},
          h('span.route-swatch', { 'aria-hidden': 'true' }),
          h('h3', {}, routeName(route.route_long_name)),
          routeStar(route.route_id, route.route_long_name)),
        running !== null && h('p.empty-note', {}, running > 0 ? t('live.count', { count: running }) : t('live.none')),
        h('div.route-detail-actions', {},
          h('button.secondary-button', { onclick: () => window.appShell.navigate('stops', { route: route.route_id }) }, t('stops.title')),
          h('button.secondary-button', { onclick: () => window.appShell.navigate('live', { route: route.route_id }) }, t('nav.live')),
          h('button.secondary-button', { onclick: () => window.appShell.navigate('routes', { route: route.route_id }) }, t('nav.routes'))));
    }));
  }
}

window.FavoritesView = FavoritesView;
