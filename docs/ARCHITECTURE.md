# アーキテクチャ

データの読み込み、方向の判定、検索用インデックスなど、内部の仕組みをまとめています。

## 目次

1. [技術スタック](#技術スタック)
2. [時刻表データの読み込み](#時刻表データの読み込み)
3. [方向判定統合機能](#方向判定統合機能)
4. [データ構造最適化](#データ構造最適化)
5. [パフォーマンス](#パフォーマンス)
6. [セキュリティ](#セキュリティ)

## 技術スタック

- **フロントエンド**: HTML5, CSS3, Vanilla JavaScript
- **データ形式**: GTFS（General Transit Feed Specification）標準形式
- **データ処理**: 
  - 事前処理済みJSONファイル（画面側、高速）
  - JSZip（ブラウザ上でのZIP解凍、フォールバック）
  - Cloudflare KV（REST API・MCP）
  - Cloudflare D1（お気に入りのバックアップ。テーブル定義は`migrations/`。変更は`npx wrangler d1 migrations apply saga-bus-navigator-favorites --remote`で反映）
- **データ管理**: Cloudflare KVによるバージョン管理とロールバック機能
- **時刻取得**: NTP over HTTP（ntp.nict.jp）
- **ホスティング**: Cloudflare Pages
- **テスト**: Vitest（単体テスト）、Playwright（E2Eテスト）

## 時刻表データの読み込み

画面（ブラウザ）は、次の順に使えるものを探して読み込みます。

1. **IndexedDBキャッシュ**（24時間有効）
2. **事前処理済みJSONファイル**（`data/processed/`）
3. **GTFS ZIPファイル**（`saga-current.zip`または`saga-YYYY-MM-DD.zip`）

事前処理済みJSONファイルを使用することで、ZIP展開のオーバーヘッドを削減し、約50-70%の高速化が期待できます。詳細は[GTFSデータの事前処理ガイド](GTFS_PREPROCESSING.md)を参照してください。

REST APIとMCP（Pages Functions）は、Cloudflare KVのデータを使います。`js/data-loader.js` にもKVから読む処理がありますが、KVを渡す呼び出しがないため、画面側では使われていません。

## 方向判定統合機能

佐賀バスナビゲーターは、GTFSデータの`direction_id`が設定されていない路線でも、停留所順序から自動的に方向を判定する機能を実装しています。

### 方向判定の仕組み

システムは以下の優先順位で方向を判定します：

1. **direction_id優先**: GTFSデータに`direction_id`が設定されている場合は、それを使用
2. **停留所順序ベース判定**: `direction_id`が空の場合、停留所の停車順序から方向を推測
3. **キャッシュ活用**: 一度判定した結果はキャッシュに保存し、再判定を回避

### 停留所順序ベースの判定ロジック

1. 各便の最初と最後の停留所を取得
2. 始点・終点の組み合わせでグループ化
3. 2つ以上のグループがある場合、それぞれを異なる方向（往路・復路）として扱う
4. 判定できない場合は`'unknown'`として設定

### 自動統合

方向判定は、データ読み込み時に自動的に実行されます：

```
GTFSデータ読み込み
  ↓
データ変換
  ↓
方向判定（enrichTripsWithDirection）← 自動実行
  ├─ 路線ごとに反復
  ├─ direction_idをチェック
  ├─ 停留所順序から方向を推測
  └─ trip.directionプロパティを設定
  ↓
インデックス生成
  ↓
統計情報生成
```

### 統計情報

データ読み込み完了後、コンソールに以下の統計情報が表示されます：

- 処理した路線数
- 方向判定に成功した路線数
- 方向判定に失敗した路線数
- direction_idが設定されていてスキップした路線数
- 各路線の方向判定成功率

### 技術詳細

詳細な設計と実装については、以下のドキュメントを参照してください：

- [方向判定統合 - 要件定義書](../.kiro/specs/direction-detection-integration/requirements.md)
- [方向判定統合 - 設計書](../.kiro/specs/direction-detection-integration/design.md)
- [方向判定統合 - 実装タスク](../.kiro/specs/direction-detection-integration/tasks.md)

## データ構造最適化

佐賀バスナビゲーターは、効率的なデータ検索とパフォーマンス向上のため、複数のインデックス戦略を実装しています。

### 最適化の概要

GTFSデータを読み込む際に、以下のインデックスを自動生成します：

1. **方向別時刻表インデックス**: 路線と方向の組み合わせで時刻表を高速検索
2. **Trip-Stopマッピング**: 各便がどの停留所を順番に経由するかを即座に取得
3. **路線メタデータ**: 路線レベルの方向情報、行き先一覧、便数を簡単に取得
4. **逆引きインデックス**: 停留所から便、路線から便への効率的な検索
5. **停留所グループ化**: 親駅による停留所の整理

### 主な機能

#### 方向別時刻表インデックス

路線と方向の組み合わせで時刻表データを高速に検索できます。

```javascript
// 路線001の往路（direction='0'）の時刻表を取得
const timetable = dataLoader.timetableByRouteAndDirection['route_001']['0'];
```

#### Trip-Stopマッピング

各便の全停留所を順序付きで取得できます。

```javascript
// 便001の全停留所を取得
const stops = dataLoader.tripStops['trip_001'];
// [{ stopId, stopName, sequence, arrivalTime }, ...]
```

#### 路線メタデータ

路線の方向情報、行き先、便数を簡単に取得できます。

```javascript
// 路線001のメタデータを取得
const metadata = dataLoader.routeMetadata['route_001'];
// { directions: ['0', '1'], headsigns: ['佐賀駅', '県庁'], tripCount: { '0': 20, '1': 18 } }
```

#### 逆引きインデックス

停留所や路線から便を効率的に検索できます。

```javascript
// 停留所001に停車する全便を取得
const trips = dataLoader.stopToTrips['stop_001'];

// 路線001の往路の全便を取得
const routeTrips = dataLoader.routeToTrips['route_001']['0'];
```

#### 停留所グループ化

親駅単位で停留所をグループ化して表示できます。

```javascript
// 佐賀駅バスセンターの全乗り場を取得
const platforms = dataLoader.stopsGrouped['station_001'];
// [{ id, name, lat, lng }, ...]
```

### パフォーマンス

- **インデックス生成**: データ読み込み時に1回のみ実行
- **検索速度**: O(1)またはO(log n)の高速検索
- **メモリ効率**: 既存データを参照し、重複を最小化

### 技術詳細

詳細な設計と実装については、以下のドキュメントを参照してください：

- [データ構造最適化 - 要件定義書](../.kiro/specs/data-structure-optimization/requirements.md)
- [データ構造最適化 - 設計書](../.kiro/specs/data-structure-optimization/design.md)
- [データ構造最適化 - 実装タスク](../.kiro/specs/data-structure-optimization/tasks.md)

## パフォーマンス

- **データ読み込み**: 
  - 事前処理済みJSONファイル使用時: 約1.5-3秒（約50-70%高速化）
  - ZIPファイル使用時: 約3-5秒
- **検索実行**: 2秒以内
- **Cloudflare CDNによる高速配信**
- **IndexedDBキャッシュ**: 24時間有効で2回目以降の読み込みを高速化

## セキュリティ

- XSS対策: `textContent`と`createElement`を使用
- CSP（Content Security Policy）設定済み
- HTTPS強制
- 入力検証実装済み

詳しくは [セキュリティ](SECURITY.md) を参照してください。
