# 佐賀バスナビゲーター

佐賀市内を走る複数事業者の路線バスを、まとめて検索・表示できるWebアプリです。出発地から目的地までの直通便と、走行中のバスの位置を調べられます。

- **アプリ**: https://bus.saga-city.link/
- **使い方**: [使い方ガイド](docs/USER_GUIDE.md)

## 主な機能

| メニュー | できること |
| --- | --- |
| 経路検索 | バス停と時刻（出発・到着・今すぐ・始発・終電）から直通便を検索。所要時間、運賃、行き先、地図を表示し、カレンダーにも登録可能 |
| 路線図 | 全路線を色分けして表示。事業者・路線名・停留所名・お気に入りで絞り込み |
| バス位置 | 走行中のバスの位置と運行情報を表示。便を選ぶと、遅れ・何停前か・停留所の通過順を確認可能 |
| お気に入り | よく乗る路線とよく使う区間を端末に保存し、次のバスを表示 |
| ヘルプ | 使い方、APIとMCPの説明、お問い合わせ、データ提供元 |

祝日・年末年始・特別ダイヤを反映し、スマートフォンからパソコンまで対応しています。

### 対象事業者

佐賀県が公開しているGTFSデータ（2026年11月14日版）に含まれる路線です。

| 事業者（データ上の名称） | 路線数 |
| --- | --- |
| 佐賀市交通局（佐賀市営バス） | 28 |
| 昭和自動車株式会社 | 43 |
| 祐徳自動車株式会社 | 17 |
| 佐賀市 | 4 |

### 対応ブラウザ

Chrome と Edge の最新版で開発・テストしています。Firefox と Safari（iOS を含む）は動作保証の対象外です。

## REST API・MCPサーバー

バス停検索、経路検索、始発・終電を REST API で提供しています。同じIPアドレスとUser-Agentからは、全エンドポイント合計で1分間に1回まで使えます。

```bash
curl "https://bus.saga-city.link/api/stops/search?q=佐賀駅&limit=5"
```

APIの一覧と使い方は、アプリのヘルプにあります。AIアシスタントから使う場合は [MCPサーバー](mcp-server/README.md) を参照してください。

## 開発を始める

Node.js 22.22.2以上、24.15以上、または26以上が必要です。

```bash
git clone https://github.com/midnight480/saga-bus-navigator.git
cd saga-bus-navigator
npm install
npm run dev    # http://localhost:8788
npm test       # 単体テスト
```

画面は HTML・CSS・Vanilla JavaScript、サーバー側は Cloudflare Pages Functions です。`main` にマージすると、自動で本番に反映されます。

## ドキュメント

| 知りたいこと | 文書 |
| --- | --- |
| アプリの使い方 | [使い方ガイド](docs/USER_GUIDE.md) |
| 環境構築、テスト、時刻表データの更新 | [開発ガイド](docs/DEVELOPMENT.md) |
| データの読み込みや方向判定の仕組み | [アーキテクチャ](docs/ARCHITECTURE.md) |
| デプロイの手順 | [デプロイ手順](docs/deployment/DEPLOYMENT.md) |
| 変更の記録 | [更新履歴](CHANGELOG.md) |
| そのほかの文書と機能ごとの設計書 | [ドキュメント一覧](docs/README.md) |

## コントリビューション・サポート

プルリクエストを歓迎します。大きな変更の場合は、まず [issue](https://github.com/midnight480/saga-bus-navigator/issues) で変更内容を議論してください。不具合の報告も issue で受け付けています。

## ライセンス

このプロジェクトはMITライセンスの下で公開されています。

## 謝辞

- 佐賀市営バス、祐徳バス、西鉄バスの時刻表データ
- OpenStreetMapコミュニティ
- NICT（情報通信研究機構）のNTPサービス
- holidays-jp.github.ioの祝日カレンダーAPI
