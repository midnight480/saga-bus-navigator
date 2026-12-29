/**
 * RealtimeVehicleController - リアルタイム車両位置と運行情報の表示制御
 * 
 * 責務:
 * - 車両位置情報の処理と表示
 * - 運行状態の判定（運行開始前/運行中/運行終了/遅延）
 * - 運行情報（運休・遅延）の表示
 * - MapControllerとの連携
 */
class RealtimeVehicleController {
  /**
   * コンストラクタ
   * @param {MapController} mapController - 地図コントローラー
   * @param {DataLoader} dataLoader - データローダー
   * @param {RealtimeDataLoader} realtimeDataLoader - リアルタイムデータローダー
   * @param {TripTimetableFormatter} tripTimetableFormatter - 時刻表フォーマッター
   */
  constructor(mapController, dataLoader, realtimeDataLoader, tripTimetableFormatter = null) {
    // 依存オブジェクト
    this.mapController = mapController;
    this.dataLoader = dataLoader;
    this.realtimeDataLoader = realtimeDataLoader;
    
    // TripTimetableFormatterの初期化
    this.tripTimetableFormatter = tripTimetableFormatter || new TripTimetableFormatter(dataLoader);
    
    // 車両マーカー管理用のMap (tripId -> Marker)
    this.vehicleMarkers = new Map();
    
    // 最終更新時刻の管理用のMap (tripId -> timestamp)
    this.lastUpdateTimes = new Map();
    
    // 静的データ（trips.txt, stops.txt, routes.txt）
    this.trips = null;
    this.stops = null;
    this.stopTimes = null;
    this.routes = null;
    
    // 運行情報表示エリア
    this.alertsContainer = null;
    
    // 翻訳マネージャー（後で設定される）
    this.translationManager = null;
    
    // AlertEnhancer（お知らせ機能拡張）
    this.alertEnhancer = null;
    
    // 処理済みお知らせのキャッシュ（alertId -> enhancedAlert）
    this.enhancedAlertsCache = new Map();
    
    console.log('[RealtimeVehicleController] コンストラクタが呼び出されました');
  }
  
  /**
   * AlertEnhancerを設定
   * @param {AlertEnhancer} alertEnhancer - AlertEnhancerインスタンス
   */
  setAlertEnhancer(alertEnhancer) {
    this.alertEnhancer = alertEnhancer;
  }
  
  /**
   * 初期化処理
   * DataLoaderから静的データを取得し、RealtimeDataLoaderのイベントリスナーを設定
   */
  async initialize() {
    try {
      console.log('[RealtimeVehicleController] 初期化を開始します');
      
      // DataLoaderから静的データ(trips.txt, stops.txt, stop_times.txt, routes.txt)を取得
      // 注意: loadGTFSData()は既にapp.jsで呼ばれているため、ここでは呼び出さない
      // データがまだ読み込まれていない場合は読み込む
      if (!this.dataLoader.trips || !this.dataLoader.gtfsStops || !this.dataLoader.stopTimes || !this.dataLoader.routes) {
        console.log('[RealtimeVehicleController] GTFSデータがまだ読み込まれていないため、読み込みます');
        await this.dataLoader.loadGTFSData();
      }
      
      this.trips = this.dataLoader.trips;
      this.stops = this.dataLoader.gtfsStops; // 生のstops.txtデータ（stop_idプロパティを持つ）
      this.stopTimes = this.dataLoader.stopTimes;
      this.routes = this.dataLoader.routes; // routes.txtデータ
      
      console.log('[RealtimeVehicleController] 静的データを読み込みました', {
        tripsCount: this.trips ? this.trips.length : 0,
        stopsCount: this.stops ? this.stops.length : 0,
        stopTimesCount: this.stopTimes ? this.stopTimes.length : 0,
        routesCount: this.routes ? this.routes.length : 0
      });
      
      // 運行情報表示エリアを作成
      this.createAlertsContainer();
      
      // RealtimeDataLoaderのイベントリスナーを設定
      this.setupEventListeners();
      
      // RealtimeDataLoaderを初期化してポーリングを開始
      await this.realtimeDataLoader.initialize();
      
      console.log('[RealtimeVehicleController] 初期化が完了しました');
      
    } catch (error) {
      console.error('[RealtimeVehicleController] 初期化に失敗しました:', error);
      throw error;
    }
  }
  
  /**
   * RealtimeDataLoaderのイベントリスナーを設定
   */
  setupEventListeners() {
    // vehiclePositionsUpdatedイベントのハンドラーを登録
    this.realtimeDataLoader.addEventListener('vehiclePositionsUpdated', (data) => {
      this.handleVehiclePositionsUpdate(data);
    });
    
    // tripUpdatesUpdatedイベントのハンドラーを登録
    this.realtimeDataLoader.addEventListener('tripUpdatesUpdated', (data) => {
      this.handleTripUpdatesUpdate(data);
    });
    
    // alertsUpdatedイベントのハンドラーを登録
    this.realtimeDataLoader.addEventListener('alertsUpdated', (data) => {
      this.handleAlertsUpdate(data);
    });
    
    console.log('[RealtimeVehicleController] イベントリスナーを設定しました');
  }
  
  /**
   * 運行情報表示エリアを作成
   */
  createAlertsContainer() {
    // 既存のコンテナがあれば削除
    const existingContainer = document.getElementById('realtime-alerts-container');
    if (existingContainer) {
      existingContainer.remove();
    }
    
    // 新しいコンテナを作成
    const container = document.createElement('div');
    container.id = 'realtime-alerts-container';
    container.className = 'realtime-alerts-container';
    container.style.display = 'none'; // 初期状態は非表示
    
    // 専用の表示場所があればそこに、なければ地図コンテナの上部に挿入
    const alertsHost = document.getElementById('realtime-alerts-host');
    const mapSection = document.querySelector('.map-section');
    if (alertsHost) {
      alertsHost.appendChild(container);
    } else if (mapSection) {
      mapSection.insertBefore(container, mapSection.firstChild);
    } else {
      // map-sectionが見つからない場合は、map-containerの親要素に挿入
      const mapContainer = document.getElementById('map-container');
      if (mapContainer && mapContainer.parentNode) {
        mapContainer.parentNode.insertBefore(container, mapContainer);
      }
    }
    
    this.alertsContainer = container;
    
    console.log('[RealtimeVehicleController] 運行情報表示エリアを作成しました');
  }
  
  /**
   * 車両位置情報更新ハンドラー
   * @param {Array} vehiclePositions - 車両位置情報の配列
   */
  handleVehiclePositionsUpdate(vehiclePositions) {
    if (!vehiclePositions || !Array.isArray(vehiclePositions)) {
      console.log('[RealtimeVehicleController] 車両位置情報がありません');
      return;
    }
    
    console.log('[RealtimeVehicleController] 車両位置情報が更新されました:', vehiclePositions.length);
    
    if (vehiclePositions.length === 0) {
      console.log('[RealtimeVehicleController] 車両位置情報がありません');
      return;
    }
    
    // 運行終了バスのカウンター
    let filteredCount = 0;
    const filteredTripIds = [];
    
    // 各車両データをループ処理
    vehiclePositions.forEach(vehicleData => {
      try {
        // trip_idを使用して静的データ(trips.txt)と突合
        const trip = this.trips.find(t => t.trip_id === vehicleData.tripId);
        
        if (!trip) {
          console.warn('[RealtimeVehicleController] trip_idが静的データに存在しません:', vehicleData.tripId);
          return;
        }
        
        // 運行状態を判定
        const vehicleStatus = this.determineVehicleStatus(vehicleData, trip);
        
        // 運行終了状態の場合はスキップ
        if (vehicleStatus.state === 'after_end') {
          // 既存のマーカーがあれば削除
          this.mapController.removeVehicleMarker(vehicleData.tripId);
          
          // フィルタリングされたバスをカウント
          filteredCount++;
          filteredTripIds.push(vehicleData.tripId);
          
          console.log('[RealtimeVehicleController] 運行終了バスをフィルタリングしました:', vehicleData.tripId);
          return;
        }
        
        // 運行中のバスのみマーカーを更新
        this.updateVehicleMarker(vehicleData, trip);
        
      } catch (error) {
        console.error('[RealtimeVehicleController] 車両位置情報の処理に失敗しました:', error, vehicleData);
      }
    });
    
    // フィルタリングされたバス数をログ出力
    if (filteredCount > 0) {
      console.log('[RealtimeVehicleController] 運行終了バスをフィルタリングしました:', {
        count: filteredCount,
        tripIds: filteredTripIds
      });
    }
    
    // 古い車両マーカーを削除（30秒以上更新がないもの）
    this.removeStaleVehicleMarkers();
  }
  
  /**
   * 車両マーカーの作成・更新処理
   * @param {Object} vehicleData - 車両位置情報
   * @param {Object} trip - 便情報（trips.txt）
   */
  updateVehicleMarker(vehicleData, trip) {
    const tripId = vehicleData.tripId;
    
    // vehicle.pbの緯度・経度を使用
    const lat = vehicleData.latitude;
    const lng = vehicleData.longitude;
    
    // 座標の妥当性チェック
    if (!this.isValidCoordinate(lat, lng)) {
      console.warn('[RealtimeVehicleController] 不正な座標:', { lat, lng, tripId });
      return;
    }
    
    // trip_idからroute_idを取得（trips.txt）
    // route_idからroute_long_nameを取得（routes.txt）
    let routeName = '路線名不明';
    
    if (trip.route_id && this.routes) {
      const route = this.routes.find(r => r.route_id === trip.route_id);
      if (route && route.route_long_name) {
        routeName = route.route_long_name;
      }
    }
    
    // tripInfoオブジェクトを作成
    const tripInfo = {
      tripId: tripId,
      routeId: trip.route_id,
      routeName: routeName
    };
    
    // 運行状態を判定
    const vehicleStatus = this.determineVehicleStatus(vehicleData, trip);
    
    // 吹き出しコンテンツを作成
    const popupContent = this.createVehiclePopupContent(vehicleData, trip, tripInfo, vehicleStatus);
    
    // MapController経由で車両マーカーを作成・更新
    // 注: MapControllerにupdateVehicleMarkerPositionメソッドが存在しない場合は、
    // 直接Leafletマーカーを作成・更新する処理を実装する必要があります
    if (this.mapController.updateVehicleMarkerPosition) {
      this.mapController.updateVehicleMarkerPosition(tripId, lat, lng, popupContent, tripInfo);
    } else {
      // MapControllerにメソッドがない場合は、直接マーカーを管理
      this.updateVehicleMarkerDirect(tripId, lat, lng, popupContent, tripInfo);
    }
    
    // 最終更新時刻を記録
    this.lastUpdateTimes.set(tripId, Date.now());
  }
  
  /**
   * 車両マーカーの吹き出しコンテンツを作成
   * @param {Object} vehicleData - 車両位置情報
   * @param {Object} trip - 便情報
   * @param {Object} tripInfo - 便情報オブジェクト
   * @param {Object} vehicleStatus - 運行状態
   * @returns {HTMLElement} 吹き出しコンテンツ
   */
  createVehiclePopupContent(vehicleData, trip, tripInfo, vehicleStatus) {
    const popupDiv = document.createElement('div');
    popupDiv.className = 'vehicle-popup';
    
    // 翻訳キーを取得
    const tripIdLabel = this.translationManager ? 
      this.translationManager.translate('vehicle.trip_id') : '便ID';
    const routeLabel = this.translationManager ? 
      this.translationManager.translate('vehicle.route') : '路線';
    const statusLabel = this.translationManager ? 
      this.translationManager.translate('vehicle.status') : '状態';
    
    // 路線名を翻訳
    const translatedRouteName = this.translationManager ? 
      this.translationManager.translateRouteName(tripInfo.routeName) : tripInfo.routeName;
    
    // 運行状態情報
    const statusContainer = document.createElement('div');
    statusContainer.className = 'vehicle-status';
    
    const h3 = document.createElement('h3');
    h3.textContent = `${tripIdLabel}: ${tripInfo.tripId}`;
    statusContainer.appendChild(h3);
    
    const routePara = document.createElement('p');
    const routeStrong = document.createElement('strong');
    routeStrong.textContent = `${routeLabel}:`;
    routePara.appendChild(routeStrong);
    routePara.appendChild(document.createTextNode(` ${translatedRouteName}`));
    statusContainer.appendChild(routePara);
    
    const statusPara = document.createElement('p');
    const statusStrong = document.createElement('strong');
    statusStrong.textContent = `${statusLabel}:`;
    statusPara.appendChild(statusStrong);
    const statusSpan = document.createElement('span');
    statusSpan.style.color = vehicleStatus.color;
    statusSpan.textContent = vehicleStatus.message;
    statusPara.appendChild(document.createTextNode(' '));
    statusPara.appendChild(statusSpan);
    statusContainer.appendChild(statusPara);
    
    popupDiv.appendChild(statusContainer);
    
    // 時刻表を追加
    const currentStopSequence = vehicleData.currentStopSequence || null;
    this.addTimetableToPopup(tripInfo.tripId, currentStopSequence, popupDiv);
    
    return popupDiv;
  }
  
  /**
   * 車両マーカーを直接管理（MapControllerにメソッドがない場合）
   * @param {string} tripId - 便ID
   * @param {number} lat - 緯度
   * @param {number} lng - 経度
   * @param {HTMLElement} popupContent - 吹き出しコンテンツ
   * @param {Object} tripInfo - 便情報
   */
  updateVehicleMarkerDirect(tripId, lat, lng, popupContent, tripInfo) {
    // 既存のマーカーがあるかチェック
    if (this.mapController.vehicleMarkers && this.mapController.vehicleMarkers.has(tripId)) {
      // 既存マーカーの位置を更新
      const marker = this.mapController.vehicleMarkers.get(tripId);
      marker.setLatLng([lat, lng]);
      marker.setPopupContent(popupContent);
    } else {
      // 新しいマーカーを作成
      const vehicleIcon = L.divIcon({
        html: '<div class="vehicle-marker">🚌</div>',
        className: 'vehicle-marker-icon',
        iconSize: [30, 30],
        iconAnchor: [15, 15]
      });
      
      const marker = L.marker([lat, lng], { icon: vehicleIcon });
      marker.bindPopup(popupContent);
      marker.addTo(this.mapController.map);
      
      // マーカーを保存
      if (!this.mapController.vehicleMarkers) {
        this.mapController.vehicleMarkers = new Map();
      }
      this.mapController.vehicleMarkers.set(tripId, marker);
    }
  }
  
  /**
   * 座標の妥当性をチェック
   * @param {number} lat - 緯度
   * @param {number} lng - 経度
   * @returns {boolean} 座標が妥当な場合true
   */
  isValidCoordinate(lat, lng) {
    return (
      typeof lat === 'number' &&
      typeof lng === 'number' &&
      !isNaN(lat) &&
      !isNaN(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    );
  }
  
  /**
   * 便の停車時刻を停車順で取得（毎回全件を走査しないように索引を作る）
   * @param {string} tripId - 便ID
   * @returns {Array<Object>} stop_times.txtの行
   */
  getStopTimesForTrip(tripId) {
    if (this._stopTimesIndexSource !== this.stopTimes) {
      this._stopTimesIndex = new Map();
      this.stopTimes.forEach(st => {
        if (!this._stopTimesIndex.has(st.trip_id)) this._stopTimesIndex.set(st.trip_id, []);
        this._stopTimesIndex.get(st.trip_id).push(st);
      });
      this._stopTimesIndex.forEach(list =>
        list.sort((a, b) => parseInt(a.stop_sequence) - parseInt(b.stop_sequence)));
      this._stopTimesIndexSource = this.stopTimes;
    }
    return this._stopTimesIndex.get(tripId) || [];
  }
  
  /**
   * 遅延時間の計算
   * @param {Object} vehicleData - 車両位置情報
   * @param {Object} trip - 便情報（trips.txt）
   * @returns {number|null} 遅延時間（分単位）、取得できない場合はnull
   */
  calculateDelay(vehicleData, trip) {
    const tripId = vehicleData.tripId;
    const update = this.latestStopUpdate(tripId);
    
    // route.pbからdelay値を取得（秒単位）
    if (update) {
      // delayがなく到着時刻だけが配信される場合は、時刻表との差を遅れとする
      if (!update.arrivalDelay && update.arrivalTime) {
        const row = this.getStopTimesForTrip(tripId)
          .find(st => parseInt(st.stop_sequence) === update.stopSequence);
        if (row) {
          const [hour, minute] = row.arrival_time.split(':').map(Number);
          const arrival = new Date(update.arrivalTime * 1000);
          const difference = arrival.getHours() * 60 + arrival.getMinutes() - (hour * 60 + minute);
          // 24時台以降の時刻や日付をまたぐ場合も、近い方の差にそろえる
          const delay = difference - Math.round(difference / 1440) * 1440;
          return this.isPlausible(vehicleData, update, delay) ? delay : null;
        }
      }
      
      if (update.arrivalDelay !== undefined && update.arrivalDelay !== null) {
        // delay値を分単位に変換
        return Math.round(update.arrivalDelay / 60);
      }
    }
    
    // route.pbが利用できない場合: vehicle.pbのcurrent_stop_sequenceとstop_times.txtを突合して遅延を推定
    if (vehicleData.currentStopSequence !== undefined && vehicleData.currentStopSequence !== null) {
      const stopTimes = this.getStopTimesForTrip(tripId);
      
      const currentStopTime = stopTimes.find(st => parseInt(st.stop_sequence) === vehicleData.currentStopSequence);
      
      if (currentStopTime) {
        // 予定到着時刻をパース（HH:MM:SS形式）
        const [schedHour, schedMinute] = currentStopTime.arrival_time.split(':').map(Number);
        const scheduledMinutes = schedHour * 60 + schedMinute;
        
        // 現在時刻を取得
        const now = new Date();
        const currentMinutes = now.getHours() * 60 + now.getMinutes();
        
        // 遅延時間を計算（分単位）
        const delayMinutes = currentMinutes - scheduledMinutes;
        const assumed = { stopSequence: vehicleData.currentStopSequence, arrivalTime: now.getTime() / 1000 };
        
        return this.isPlausible(vehicleData, assumed, delayMinutes) ? delayMinutes : null;
      }
    }
    
    // 遅延情報が取得できない場合
    return null;
  }
  
  /**
   * ルート最新情報更新ハンドラー
   * @param {Array} tripUpdates - ルート最新情報の配列
   */
  handleTripUpdatesUpdate(tripUpdates) {
    if (!tripUpdates || !Array.isArray(tripUpdates)) {
      console.log('[RealtimeVehicleController] ルート最新情報がありません');
      this.tripUpdates = [];
      return;
    }
    
    console.log('[RealtimeVehicleController] ルート最新情報が更新されました:', tripUpdates.length);
    
    // tripUpdatesを保存（calculateDelay()で使用）
    this.tripUpdates = tripUpdates;
  }
  
  /**
   * 最後に到着した停留所の記録。
   * まだ着いていない先の停留所の記録が混ざることがあるため、停車順ではなく到着時刻で選ぶ
   * @param {string} tripId - 便ID
   * @returns {Object|null} stop_time_update。記録がない場合はnull
   */
  latestStopUpdate(tripId) {
    const tripUpdate = (this.tripUpdates || []).find(tu => tu.tripId === tripId);
    const updates = (tripUpdate && tripUpdate.stopTimeUpdates) || [];
    const now = Date.now() / 1000;
    const arrived = updates.filter(({ arrivalTime }) => arrivalTime && arrivalTime <= now);
    if (arrived.length > 0) {
      return arrived.reduce((latest, update) => (update.arrivalTime >= latest.arrivalTime ? update : latest));
    }
    return updates.reduce((latest, update) =>
      (!latest || update.stopSequence >= latest.stopSequence ? update : latest), null);
  }
  
  /**
   * 到着の記録から求めた遅れが、バスの現在地と合っているか
   * @param {Object} vehicleData - 車両位置情報
   * @param {Object} update - 到着の記録 { stopSequence, arrivalTime }
   * @param {number} delay - 記録から求めた遅れ（分）
   * @returns {boolean} 記録を信用できる場合true
   */
  isPlausible({ tripId, latitude, longitude, timestamp }, update, delay) {
    // 予定より大幅に早く走ることはない
    if (delay < -15) return false;
    if (!latitude || !longitude) return true;
    
    if (this._stopByIdSource !== this.stops) {
      this._stopById = new Map((this.stops || []).map(stop => [stop.stop_id, stop]));
      this._stopByIdSource = this.stops;
    }
    const distance = (a, b) => Math.hypot((a[0] - b[0]) * 111,
      (a[1] - b[1]) * 111 * Math.cos(latitude * Math.PI / 180)); // km
    const minutesOf = time => {
      const [hour, minute] = time.split(':').map(Number);
      return hour * 60 + minute;
    };
    const rows = this.getStopTimesForTrip(tripId);
    const recorded = rows.find(row => parseInt(row.stop_sequence) === update.stopSequence);
    if (!recorded) return true;
    
    // 停留所の間ごとに、そこを走っている場合の寄り道の長さと、時刻表での通過時刻を求める
    const segments = [];
    for (let i = 0; i + 1 < rows.length; i++) {
      const stops = [rows[i], rows[i + 1]].map(row => this._stopById.get(row.stop_id));
      if (!stops[0] || !stops[1]) continue;
      const [from, to] = stops.map(stop => [Number(stop.stop_lat), Number(stop.stop_lon)]);
      const before = distance(from, [latitude, longitude]);
      const after = distance([latitude, longitude], to);
      const start = minutesOf(rows[i].departure_time);
      const end = minutesOf(rows[i + 1].arrival_time);
      segments.push({
        detour: before + after - distance(from, to),
        time: start + (end - start) * (before / (before + after || 1))
      });
    }
    if (segments.length === 0) return true;
    
    // 記録された停留所から現在地まで、時刻表よりはるかに速く（1.5倍＋10分を超えて）走ったことになる記録は信用しない。
    // 往復や循環で同じ道を2回通る便は、合う方の区間があればよい
    const elapsed = Math.max(0, ((timestamp || Date.now() / 1000) - update.arrivalTime) / 60);
    const nearest = Math.min(...segments.map(({ detour }) => detour));
    return segments.some(({ detour, time }) => detour <= nearest + 0.5
      && Math.abs(time - minutesOf(recorded.arrival_time)) <= elapsed * 1.5 + 10);
  }
  
  /**
   * 最後に到着した停留所の停車順
   * @param {string} tripId - 便ID
   * @returns {number} 停車順。記録がない場合は0
   */
  lastArrivedSequence(tripId) {
    const update = this.latestStopUpdate(tripId);
    return update && update.arrivalTime && update.arrivalTime <= Date.now() / 1000 ? update.stopSequence || 0 : 0;
  }
  
  /**
   * 終点の予定時刻を過ぎても、遅れて走行中かどうか
   * @param {Object} vehicleData - 車両位置情報
   * @param {Object} trip - 便情報（trips.txt）
   * @param {number} overrun - 終点の予定時刻からの経過時間（分）
   * @returns {boolean} まだ終点に着いていないと判断できる場合true
   */
  isRunningLate(vehicleData, trip, overrun) {
    // 終点に着いた後も配信が続くことがあるため、長く経過したものは運行終了とみなす
    if (overrun > 60) return false;
    const sequence = vehicleData.currentStopSequence;
    if (!sequence) return overrun <= (this.calculateDelay(vehicleData, trip) || 0);
    
    const stopTimes = this.getStopTimesForTrip(vehicleData.tripId);
    const lastStopTime = stopTimes[stopTimes.length - 1];
    const lastSequence = parseInt(lastStopTime.stop_sequence);
    if (this.lastArrivedSequence(vehicleData.tripId) >= lastSequence) return false;
    if (sequence < lastSequence) return true;
    if (vehicleData.currentStatus === 1 || vehicleData.currentStatus === 'STOPPED_AT') return false;
    
    // 終点へ向かっている途中か、着いた後かは、終点までの距離（約200m）で見分ける
    const stop = (this.stops || []).find(s => s.stop_id === lastStopTime.stop_id);
    if (!stop) return false;
    const dy = (vehicleData.latitude - Number(stop.stop_lat)) * 111000;
    const dx = (vehicleData.longitude - Number(stop.stop_lon)) * 111000 * Math.cos(vehicleData.latitude * Math.PI / 180);
    return Math.hypot(dx, dy) > 200;
  }
  
  /**
   * 運行状態の判定
   * @param {Object} vehicleData - 車両位置情報
   * @param {Object} trip - 便情報（trips.txt）
   * @returns {Object} 運行状態オブジェクト { state, message, color }
   */
  determineVehicleStatus(vehicleData, trip) {
    const now = Date.now();
    const tripId = vehicleData.tripId;
    
    // stop_times.txtから該当便の停車時刻を取得
    const stopTimes = this.getStopTimesForTrip(tripId);
    
    if (stopTimes.length === 0) {
      console.warn('[RealtimeVehicleController] stop_timesが見つかりません:', tripId);
      const message = this.translationManager ? 
        this.translationManager.translate('vehicle.status_unknown') : '運行状態不明';
      return {
        state: 'unknown',
        message: message,
        color: 'gray'
      };
    }
    
    // 最初と最後の停車時刻を取得
    const firstStopTime = stopTimes[0];
    const lastStopTime = stopTimes[stopTimes.length - 1];
    
    // 現在時刻を取得（HH:MM形式）
    const currentDate = new Date(now);
    const currentHour = currentDate.getHours();
    const currentMinute = currentDate.getMinutes();
    
    // 出発時刻と到着時刻をパース（HH:MM:SS形式）
    const [startHour, startMinute] = firstStopTime.departure_time.split(':').map(Number);
    const [endHour, endMinute] = lastStopTime.arrival_time.split(':').map(Number);
    
    // 時刻を分単位に変換
    const currentMinutes = currentHour * 60 + currentMinute;
    const startMinutes = startHour * 60 + startMinute;
    const endMinutes = endHour * 60 + endMinute;
    
    // 運行開始前
    if (currentMinutes < startMinutes) {
      const message = this.translationManager ? 
        this.translationManager.translate('vehicle.status_before_start') : '運行開始前です';
      return {
        state: 'before_start',
        message: message,
        color: 'yellow'
      };
    }
    
    // 運行終了
    if (currentMinutes > endMinutes && !this.isRunningLate(vehicleData, trip, currentMinutes - endMinutes)) {
      const message = this.translationManager ? 
        this.translationManager.translate('vehicle.status_after_end') : '運行終了しました';
      return {
        state: 'after_end',
        message: message,
        color: 'black'
      };
    }
    
    // 運行中 - 遅延時間を計算
    const delay = this.calculateDelay(vehicleData, trip);
    
    if (delay === null) {
      // 遅延情報が取得できない場合
      const message = this.translationManager ? 
        this.translationManager.translate('vehicle.status_in_transit') : '運行中';
      return {
        state: 'in_transit',
        message: message,
        color: 'blue'
      };
    }
    
    // 定刻通り (±2分以内)
    if (Math.abs(delay) <= 2) {
      const message = this.translationManager ? 
        this.translationManager.translate('vehicle.status_on_time') : '定刻通りです';
      return {
        state: 'on_time',
        message: message,
        color: 'green'
      };
    }
    
    // 遅延 (3分以上)
    if (delay >= 3) {
      const message = this.translationManager ? 
        this.translationManager.translate('vehicle.status_delayed', { delay }) : `予定より${delay}分遅れ`;
      return {
        state: 'delayed',
        message: message,
        color: 'red'
      };
    }
    
    // 早着（マイナスの遅延）
    const message = this.translationManager ? 
      this.translationManager.translate('vehicle.status_early', { delay: Math.abs(delay) }) : `予定より${Math.abs(delay)}分早い`;
    return {
      state: 'early',
      message: message,
      color: 'green'
    };
  }
  
  /**
   * 言語切り替え時に車両マーカーを更新
   */
  updateVehicleMarkersForLanguageChange() {
    if (!this.mapController || !this.mapController.vehicleMarkers) {
      return;
    }
    
    // 全ての車両マーカーを更新
    this.mapController.vehicleMarkers.forEach((marker, tripId) => {
      try {
        // tripIdからtrip情報を取得
        const trip = this.trips.find(t => t.trip_id === tripId);
        if (!trip) {
          return;
        }
        
        // 現在の車両データを取得（簡易版 - 実際の実装では保存されたデータを使用）
        // ここでは、マーカーのpopupから情報を取得するか、別途保存されたデータを使用
        const popup = marker.getPopup();
        if (popup && popup.isOpen()) {
          // ポップアップが開いている場合は、内容を更新
          const vehicleData = {
            tripId: tripId,
            currentStopSequence: null // 実際の実装では保存されたデータを使用
          };
          
          const vehicleStatus = this.determineVehicleStatus(vehicleData, trip);
          
          // route_idからroute_nameを取得
          let routeName = '路線名不明';
          if (trip.route_id && this.routes) {
            const route = this.routes.find(r => r.route_id === trip.route_id);
            if (route && route.route_long_name) {
              routeName = route.route_long_name;
            }
          }
          
          const tripInfo = {
            tripId: tripId,
            routeId: trip.route_id,
            routeName: routeName
          };
          
          const popupContent = this.createVehiclePopupContent(vehicleData, trip, tripInfo, vehicleStatus);
          marker.setPopupContent(popupContent);
        }
      } catch (error) {
        console.error(`[RealtimeVehicleController] 車両マーカー更新エラー: tripId=${tripId}`, error);
      }
    });
  }
  
  /**
   * 古い車両マーカーの削除処理
   * 最終更新時刻が30秒以上前の車両マーカーを削除
   */
  removeStaleVehicleMarkers() {
    const now = Date.now();
    const STALE_THRESHOLD = 30 * 1000; // 30秒
    
    const staleMarkers = [];
    
    // 最終更新時刻が30秒以上前の車両マーカーを検索
    this.lastUpdateTimes.forEach((lastUpdateTime, tripId) => {
      if (now - lastUpdateTime > STALE_THRESHOLD) {
        staleMarkers.push(tripId);
      }
    });
    
    // 古いマーカーを削除
    staleMarkers.forEach(tripId => {
      // MapController.removeVehicleMarker()を呼び出して削除
      this.mapController.removeVehicleMarker(tripId);
      
      // 最終更新時刻の管理Mapから削除
      this.lastUpdateTimes.delete(tripId);
      this.vehicleMarkers.delete(tripId);
      
      console.log('[RealtimeVehicleController] 古い車両マーカーを削除しました:', tripId);
    });
    
    if (staleMarkers.length > 0) {
      console.log('[RealtimeVehicleController] 古い車両マーカーを削除しました:', staleMarkers.length);
    }
  }
  
  /**
   * 運行情報更新ハンドラー
   * @param {Array} alerts - 運行情報の配列
   */
  handleAlertsUpdate(alerts) {
    if (!alerts || !Array.isArray(alerts)) {
      console.log('[RealtimeVehicleController] 運行情報がありません');
      // 運行情報がない場合はクリア
      this.clearAlerts();
      return;
    }
    
    console.log('[RealtimeVehicleController] 運行情報が更新されました:', alerts.length);
    
    if (alerts.length === 0) {
      // 運行情報がない場合はクリア
      this.clearAlerts();
      return;
    }
    
    const now = Date.now() / 1000; // 秒単位に変換
    
    // active_periodを確認し、現在時刻が有効期間内の情報のみをフィルタ
    const activeAlerts = alerts.filter(alert => {
      if (!alert.activeStart || !alert.activeEnd) {
        // active_periodが設定されていない場合は常に有効
        return true;
      }
      
      return now >= alert.activeStart && now <= alert.activeEnd;
    });
    
    if (activeAlerts.length === 0) {
      // 有効な運行情報がない場合はクリア
      this.clearAlerts();
      return;
    }
    
    // header_textまたはdescription_textに「運休」が含まれる場合は運休として分類
    const cancellations = [];
    const delays = [];
    
    activeAlerts.forEach(alert => {
      const headerText = alert.headerText || '';
      const descriptionText = alert.descriptionText || '';
      
      if (headerText.includes('運休') || descriptionText.includes('運休')) {
        cancellations.push(alert);
      } else {
        delays.push(alert);
      }
    });
    
    // displayAlerts()を呼び出して表示
    this.displayAlerts(cancellations, delays);
  }
  
  /**
   * 運行情報表示
   * @param {Array} cancellations - 運休情報の配列
   * @param {Array} delays - 遅延情報の配列
   */
  displayAlerts(cancellations, delays) {
    if (!this.alertsContainer) {
      console.error('[RealtimeVehicleController] 運行情報表示エリアが見つかりません');
      return;
    }
    
    // コンテナをクリア
    while (this.alertsContainer.firstChild) {
      this.alertsContainer.removeChild(this.alertsContainer.firstChild);
    }
    
    // 運休情報: 赤色の文字色で全件表示
    if (cancellations.length > 0) {
      const cancellationSection = document.createElement('div');
      cancellationSection.className = 'alert-section alert-section-cancellation';
      
      const cancellationTitle = document.createElement('h3');
      cancellationTitle.className = 'alert-title';
      cancellationTitle.textContent = '運休情報';
      cancellationSection.appendChild(cancellationTitle);
      
      cancellations.forEach(alert => {
        const alertCard = this.createAlertCard(alert, 'red');
        cancellationSection.appendChild(alertCard);
      });
      
      this.alertsContainer.appendChild(cancellationSection);
    }
    
    // 遅延情報: 黄色の文字色で最大5件表示
    if (delays.length > 0) {
      const delaySection = document.createElement('div');
      delaySection.className = 'alert-section alert-section-delay';
      
      const delayTitle = document.createElement('h3');
      delayTitle.className = 'alert-title';
      delayTitle.textContent = (typeof window !== 'undefined' && window.translationManager) 
        ? window.translationManager.translate('alert.delay_title')
        : 'お知らせ';
      delaySection.appendChild(delayTitle);
      
      const displayDelays = delays.slice(0, 5);
      displayDelays.forEach(alert => {
        const alertCard = this.createAlertCard(alert, 'yellow');
        delaySection.appendChild(alertCard);
      });
      
      // 遅延情報が6件以上の場合: 「詳細はこちら」リンクを表示
      if (delays.length > 5) {
        const moreLink = document.createElement('a');
        moreLink.className = 'alert-more-link';
        moreLink.href = 'http://opendata.sagabus.info/';
        moreLink.target = '_blank';
        moreLink.rel = 'noopener noreferrer';
        moreLink.textContent = `詳細はこちら（他${delays.length - 5}件）`;
        delaySection.appendChild(moreLink);
      }
      
      this.alertsContainer.appendChild(delaySection);
    }
    
    // コンテナを表示
    this.alertsContainer.style.display = 'block';
    
    console.log('[RealtimeVehicleController] 運行情報を表示しました:', {
      cancellations: cancellations.length,
      delays: delays.length
    });
  }
  
  /**
   * 運行情報カードを作成（折りたたみ機能付き）
   * AlertEnhancerを使用してURLハイパーリンク化と翻訳を適用
   * @param {Object} alert - 運行情報
   * @param {string} color - 文字色 ('red' | 'yellow')
   * @returns {HTMLElement} 運行情報カード
   */
  createAlertCard(alert, color) {
    const card = document.createElement('div');
    card.className = `alert-card alert-card-${color}`;
    
    // お知らせIDを生成（キャッシュキーとして使用）
    const alertId = alert.id || this._generateAlertId(alert);
    card.setAttribute('data-alert-id', alertId);
    
    // タイトル部分（クリック可能）
    const titleContainer = document.createElement('div');
    titleContainer.className = 'alert-title-container';
    titleContainer.setAttribute('role', 'button');
    titleContainer.setAttribute('tabindex', '0');
    titleContainer.setAttribute('aria-expanded', 'false');
    
    // 展開/折りたたみアイコン
    const toggleIcon = document.createElement('span');
    toggleIcon.className = 'alert-toggle-icon';
    toggleIcon.textContent = '▶';
    toggleIcon.setAttribute('aria-hidden', 'true');
    
    // タイトルテキスト（headerTextを使用）
    const header = document.createElement('span');
    header.className = 'alert-header';
    
    if (alert.headerText) {
      // AlertEnhancerが設定されている場合はURLハイパーリンク化を適用
      if (this.alertEnhancer) {
        header.replaceChildren(this._getProcessedNodes(alert, 'header'));
      } else {
        header.textContent = alert.headerText;
      }
      titleContainer.appendChild(toggleIcon);
      titleContainer.appendChild(header);
    } else if (alert.descriptionText) {
      // headerTextがない場合はdescriptionTextをタイトルとして使用
      if (this.alertEnhancer) {
        header.replaceChildren(this._getProcessedNodes(alert, 'description'));
      } else {
        header.textContent = alert.descriptionText;
      }
      titleContainer.appendChild(toggleIcon);
      titleContainer.appendChild(header);
    }
    
    card.appendChild(titleContainer);
    
    // 本文部分（初期状態は非表示、headerTextとdescriptionTextの両方がある場合のみ）
    if (alert.descriptionText && alert.headerText) {
      const descriptionContainer = document.createElement('div');
      descriptionContainer.className = 'alert-description-container';
      descriptionContainer.style.display = 'none';
      
      const description = document.createElement('p');
      description.className = 'alert-description';
      
      // AlertEnhancerが設定されている場合はURLハイパーリンク化を適用
      if (this.alertEnhancer) {
        description.replaceChildren(this._getProcessedNodes(alert, 'description'));
      } else {
        description.textContent = alert.descriptionText;
      }
      descriptionContainer.appendChild(description);
      
      card.appendChild(descriptionContainer);
    }
    
    // お知らせに詳細ページのURLが付いている場合は、開閉に関係なくリンクを表示
    const url = (alert.url || '').trim();
    if (typeof window !== 'undefined' && window.URLParser && window.URLParser.isValidURL(url)) {
      const label = window.translationManager
        ? window.translationManager.translate('alert.open_link')
        : '詳しく見る';
      const link = window.URLParser.createLinkElement(url, label);
      link.className = 'alert-link';
      card.appendChild(link);
    }
    
    // AlertEnhancerが設定されている場合、非同期翻訳を開始
    if (this.alertEnhancer && this.alertEnhancer.shouldTranslate()) {
      this._startAsyncTranslation(alert, alertId, card);
    }
    
    // クリックイベントで展開/折りたたみ
    titleContainer.addEventListener('click', (e) => {
      // 見出し内のリンクを押したときは開閉しない
      if (e.target.closest?.('a')) return;
      this.toggleAlertCard(card, titleContainer, toggleIcon);
    });
    
    // キーボード操作対応（Enter/Spaceキー）
    titleContainer.addEventListener('keydown', (e) => {
      if (e.target.closest?.('a')) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.toggleAlertCard(card, titleContainer, toggleIcon);
      }
    });
    
    return card;
  }
  
  /**
   * お知らせIDを生成
   * @private
   * @param {Object} alert - お知らせデータ
   * @returns {string} 生成されたID
   */
  _generateAlertId(alert) {
    const text = (alert.headerText || '') + (alert.descriptionText || '');
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
      const char = text.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return `alert-${Math.abs(hash)}`;
  }
  
  /**
   * 処理済みノードを取得（URLハイパーリンク化済み）
   * @private
   * @param {Object} alert - お知らせデータ
   * @param {string} field - フィールド名（'header' | 'description'）
   * @returns {DocumentFragment|string} 処理済みノードまたはテキスト
   */
  _getProcessedNodes(alert, field) {
    const alertId = alert.id || this._generateAlertId(alert);
    
    // キャッシュから取得
    const cachedAlert = this.enhancedAlertsCache.get(alertId);
    let text = '';
    if (cachedAlert) {
      text = this.alertEnhancer.getDisplayText(cachedAlert, field);
    } else {
      text = field === 'header' ? alert.headerText : alert.descriptionText;
    }
    
    if (typeof window !== 'undefined' && window.URLParser && window.URLParser.parseURLsToNodes) {
      return window.URLParser.parseURLsToNodes(text || '');
    }
    
    const fragment = document.createDocumentFragment();
    fragment.textContent = text || '';
    return fragment;
  }
  
  /**
   * 非同期翻訳を開始
   * @private
   * @param {Object} alert - お知らせデータ
   * @param {string} alertId - お知らせID
   * @param {HTMLElement} card - カード要素
   */
  async _startAsyncTranslation(alert, alertId, card) {
    try {
      // ローディング状態を表示
      card.classList.add('alert-card-loading');
      
      // AlertEnhancerで処理
      const enhancedAlert = await this.alertEnhancer.processAlert(alert, {
        onTranslationComplete: (result) => {
          // 翻訳完了時にUIを更新
          this._updateAlertCardWithTranslation(alertId, result, card);
        }
      });
      
      // キャッシュに保存
      this.enhancedAlertsCache.set(alertId, enhancedAlert);
      
    } catch (error) {
      console.warn('[RealtimeVehicleController] 翻訳処理でエラーが発生しました:', error);
      card.classList.remove('alert-card-loading');
    }
  }
  
  /**
   * 翻訳完了後にカードを更新
   * @private
   * @param {string} alertId - お知らせID
   * @param {Object} enhancedAlert - 処理済みお知らせ
   * @param {HTMLElement} card - カード要素
   */
  _updateAlertCardWithTranslation(alertId, enhancedAlert, card) {
    // キャッシュを更新
    this.enhancedAlertsCache.set(alertId, enhancedAlert);
    
    // ローディング状態を解除
    card.classList.remove('alert-card-loading');
    
    // 翻訳がある場合のみUIを更新
    if (enhancedAlert.hasTranslation) {
      // ヘッダーを更新
      const header = card.querySelector('.alert-header');
      if (header) {
        const headerText = this.alertEnhancer.getDisplayText(enhancedAlert, 'header');
        if (headerText) {
          if (typeof window !== 'undefined' && window.URLParser && window.URLParser.parseURLsToNodes) {
            header.replaceChildren(window.URLParser.parseURLsToNodes(headerText));
          } else {
            header.textContent = headerText;
          }
        }
      }
      
      // 説明を更新
      const description = card.querySelector('.alert-description');
      if (description) {
        const descriptionText = this.alertEnhancer.getDisplayText(enhancedAlert, 'description');
        if (descriptionText) {
          if (typeof window !== 'undefined' && window.URLParser && window.URLParser.parseURLsToNodes) {
            description.replaceChildren(window.URLParser.parseURLsToNodes(descriptionText));
          } else {
            description.textContent = descriptionText;
          }
        }
      }
      
      // 翻訳済みマーカーを追加
      card.classList.add('alert-card-translated');
    }
  }
  
  /**
   * 言語変更時にお知らせ表示を更新
   * 要件3.5: 言語設定の変更を検出してお知らせ表示を更新する
   */
  onLanguageChange() {
    // キャッシュをクリア
    this.enhancedAlertsCache.clear();
    
    // AlertEnhancerに言語変更を通知
    if (this.alertEnhancer) {
      const currentLanguage = this.alertEnhancer.getCurrentLanguage();
      this.alertEnhancer.onLanguageChange(currentLanguage);
    }
    
    // 現在表示中のお知らせを再取得して再表示
    if (this.realtimeDataLoader && this.realtimeDataLoader.alerts) {
      this.handleAlertsUpdate(this.realtimeDataLoader.alerts);
    }
  }
  
  /**
   * 運行情報カードの展開/折りたたみを切り替え
   * @param {HTMLElement} card - カード要素
   * @param {HTMLElement} titleContainer - タイトルコンテナ
   * @param {HTMLElement} toggleIcon - アイコン要素
   */
  toggleAlertCard(card, titleContainer, toggleIcon) {
    const descriptionContainer = card.querySelector('.alert-description-container');
    const isExpanded = titleContainer.getAttribute('aria-expanded') === 'true';
    
    if (isExpanded) {
      // 折りたたみ
      if (descriptionContainer) {
        descriptionContainer.style.display = 'none';
      }
      toggleIcon.textContent = '▶';
      titleContainer.setAttribute('aria-expanded', 'false');
    } else {
      // 展開
      if (descriptionContainer) {
        descriptionContainer.style.display = 'block';
      }
      toggleIcon.textContent = '▼';
      titleContainer.setAttribute('aria-expanded', 'true');
    }
  }
  
  /**
   * 運行情報クリア処理
   */
  clearAlerts() {
    if (!this.alertsContainer) {
      return;
    }
    
    // コンテナをクリア
    while (this.alertsContainer.firstChild) {
      this.alertsContainer.removeChild(this.alertsContainer.firstChild);
    }
    
    // 運行情報表示エリアを非表示にする
    this.alertsContainer.style.display = 'none';
    
    console.log('[RealtimeVehicleController] 運行情報をクリアしました');
  }
  
  /**
   * 車両マーカーの吹き出しに時刻表を追加
   * @param {string} tripId - 便ID
   * @param {number|null} currentStopSequence - 現在位置の停車順序
   * @param {HTMLElement} popupElement - 吹き出し要素
   */
  addTimetableToPopup(tripId, currentStopSequence, popupElement) {
    try {
      if (!tripId) {
        console.warn('[RealtimeVehicleController] tripIdが指定されていません');
        return;
      }
      
      if (!popupElement) {
        console.warn('[RealtimeVehicleController] popupElementが指定されていません');
        return;
      }
      
      // TripTimetableFormatterを使用して時刻表テキストを生成
      const timetableText = this.tripTimetableFormatter.formatTimetableText(tripId, {
        currentStopSequence: currentStopSequence,
        highlightCurrent: false  // テキスト形式では強調表示を無効化
      });
      
      // 時刻表を吹き出しに追加
      const timetableContainer = document.createElement('div');
      timetableContainer.className = 'trip-timetable-text';
      
      const timetableLabel = document.createElement('div');
      timetableLabel.style.fontWeight = 'bold';
      timetableLabel.style.marginBottom = '6px';
      // 翻訳キーを使用（「時刻表:」の形式で表示）
      const timetableTitle = this.translationManager ? 
        this.translationManager.translate('modal.timetable_title') : '時刻表';
      timetableLabel.textContent = `${timetableTitle}:`;
      timetableContainer.appendChild(timetableLabel);
      
      const timetableContent = document.createElement('div');
      timetableContent.textContent = timetableText;
      // CSSクラスでスクロールバーのスタイルが適用される
      timetableContainer.appendChild(timetableContent);
      
      popupElement.appendChild(timetableContainer);
      
      console.log(`[RealtimeVehicleController] 時刻表を吹き出しに追加しました: tripId=${tripId}`);
      
    } catch (error) {
      console.error(`[RealtimeVehicleController] 時刻表追加エラー: tripId=${tripId}`, error);
      this.handleTimetableError(error, tripId, popupElement);
    }
  }
  
  /**
   * 時刻表表示エラーハンドリング
   * @param {Error} error - エラーオブジェクト
   * @param {string} tripId - 便ID
   * @param {HTMLElement} popupElement - 吹き出し要素
   */
  handleTimetableError(error, tripId, popupElement) {
    try {
      // エラーログを出力
      console.error(`[RealtimeVehicleController] 時刻表表示エラー: tripId=${tripId}, error=${error.message}`);
      
      // エラーメッセージを吹き出しに表示
      if (popupElement) {
        const errorContainer = document.createElement('div');
        errorContainer.className = 'trip-timetable';
        const p = document.createElement('p');
        p.textContent = '時刻表情報の取得に失敗しました';
        errorContainer.replaceChildren(p);
        popupElement.appendChild(errorContainer);
      }
      
      // 既存の運行状態情報は引き続き表示される（何もしない）
      
    } catch (handlingError) {
      console.error('[RealtimeVehicleController] エラーハンドリング中にエラーが発生しました:', handlingError);
    }
  }
}

// グローバルスコープに公開
if (typeof window !== 'undefined') {
  window.RealtimeVehicleController = RealtimeVehicleController;
}
