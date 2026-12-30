# 佐賀バスナビ

佐賀県が公開しているバスのオープンデータを使い、路線バスをまとめて調べられるWebアプリです。出発地から目的地までの直通便と、走行中のバスの位置がわかります。

- **アプリを開く**: https://bus.saga-city.link/
- **使い方**: [使い方ガイド](docs/USER_GUIDE.md)

## できること

| メニュー | 内容 |
| --- | --- |
| 経路検索 | 停留所と時刻（今すぐ・出発・到着・始発・終電）から直通便を探す。所要時間、運賃、地図を表示し、カレンダーにも登録できる |
| 路線図 | 路線を色分けして表示し、事業者・路線名・停留所名で絞り込む |
| バス位置 | 走行中のバスの位置、遅れ、運行のお知らせを表示する。停留所の一覧では、バスがどこまで来ているかを確認できる |
| お気に入り | よく乗る路線と区間を保存し、次のバスを表示する。バックアップすると、別の端末でも復元できる |
| ヘルプ | 使い方、APIとMCPの説明、データの提供元 |

- 祝日や年末年始などの特別ダイヤに対応
- 日本語と英語を切り替え可能
- スマートフォンのホーム画面に追加して、アプリのように使える

乗り換えの検索には対応していません。

## 使っているデータ

時刻表と運行情報は、[佐賀県が公開しているオープンデータ](http://opendata.sagabus.info/)です。このデータに含まれる路線が対象で、アプリの「路線図」で確認できます。

## 対応ブラウザ

Chrome と Edge の最新版で開発・テストしています。iPhone の Safari でも動作を確認しています。Firefox と Mac の Safari は動作保証の対象外です。

## REST API・MCPサーバー

停留所の検索、経路の検索、始発・終電の取得を REST API で公開しています。

```bash
curl -G "https://bus.saga-city.link/api/stops/search" --data-urlencode "q=佐賀駅"
```

利用回数の制限があります。制限とAPIの一覧は、アプリのヘルプにある「API」を見てください。AIアシスタントから使う場合は [MCPサーバー](mcp-server/README.md) を参照してください。

## 開発を始める

必要な Node.js のバージョンは [開発ガイド](docs/DEVELOPMENT.md#前提条件) にあります。

```bash
git clone https://github.com/midnight480/saga-bus-navigator.git
cd saga-bus-navigator
npm install
npm run dev    # http://localhost:8788
npm test       # 単体テスト
```

画面は HTML・CSS・Vanilla JavaScript と Leaflet、サーバー側は Cloudflare Pages Functions です。`main` にマージすると、自動で本番に反映されます。

### 時刻表データを差し替えるとき

時刻表は `data/saga-current.zip`（GTFS形式）から読み込みます。差し替えるときは、次の2つも必要です。

- **APIとMCP用のデータの更新**: Cloudflare KV に別に置いているため、[更新手順](docs/DEVELOPMENT.md#時刻表データの更新) に沿って反映する
- **英語名の追加**: 新しい停留所と路線は `data/bus_stops_mapping.csv` と `data/route_names_mapping.csv` に、行き先の地名と事業者は `js/i18n/headsign-translator.js` に追加する。不足があると `npm test` が失敗する

## ドキュメント

| 知りたいこと | 文書 |
| --- | --- |
| アプリの使い方 | [使い方ガイド](docs/USER_GUIDE.md) |
| 環境構築、テスト、時刻表データの更新 | [開発ガイド](docs/DEVELOPMENT.md) |
| データの読み込みや方向判定の仕組み | [アーキテクチャ](docs/ARCHITECTURE.md) |
| デプロイの手順 | [デプロイ手順](docs/deployment/DEPLOYMENT.md) |
| 変更の記録 | [アプリの更新履歴](https://bus.saga-city.link/#/help)（ヘルプの「更新履歴」） |
| そのほかの文書と機能ごとの設計書 | [ドキュメント一覧](docs/README.md) |

## 不具合の報告・変更の提案

[issue](https://github.com/midnight480/saga-bus-navigator/issues) とプルリクエストで受け付けています。大きな変更は、先に issue で相談してください。

## ライセンス

[MITライセンス](LICENSE)です。

## 謝辞

- 佐賀県（時刻表と運行情報のオープンデータ）
- OpenStreetMap（地図）と Leaflet（地図の表示）
- OpenRouteService（道路に沿った経路）
- 情報通信研究機構（NICT）の時刻サーバー
- Holidays JP API（祝日）
