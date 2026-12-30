# ドキュメント一覧

プロジェクトの概要は [README](../README.md) にあります。

## 使う・始める

- [使い方ガイド](USER_GUIDE.md)
- [開発ガイド](DEVELOPMENT.md)
- [PWA対応の手順書](PWA.md)
- [アーキテクチャ](ARCHITECTURE.md)
- [E2Eテスト実行ガイド](../e2e/README.md)
- [更新履歴の書き方](DEVELOPMENT.md#更新履歴の書き方)

## 時刻表データ（GTFS・Cloudflare KV）

- [GTFSデータの事前処理](GTFS_PREPROCESSING.md)
- [KV統合](KV_INTEGRATION.md)
- [KVアップロードスクリプト](KV_UPLOAD_SCRIPTS.md)
- [KV運用手順書](KV_OPERATIONS.md)
- [KVトラブルシューティング](KV_TROUBLESHOOTING.md)
- [GTFS移行ガイド](GTFS_MIGRATION.md)

## API・外部サービス

- [フロントエンドのクラス](API.md)
- [APIのCORS対応](API_CORS_IMPLEMENTATION.md)
- [MCPサーバー](../mcp-server/README.md)
- [MCP Apps](MCP_APPS.md)
- [ORS経路描画](ORS_INTEGRATION.md)
- [ORS設定ファイル](ORS_CONFIG.md)
- [ORS APIキー管理](ORS_API_KEY_MANAGEMENT.md)
- [お知らせの英訳](TRANSLATION_SETUP.md)

## 設計・品質

- [要件定義書](REQUIREMENT.md)
- [セキュリティ](SECURITY.md)
- [レスポンシブデザイン](RESPONSIVE_DESIGN.md)
- [パフォーマンス最適化](PERFORMANCE_OPTIMIZATION.md)
- [改善案](enhance.md)

## デプロイ

- [デプロイ手順](deployment/DEPLOYMENT.md)
- [クイックスタート](deployment/QUICKSTART_DEPLOY.md)
- [ビルド設定](deployment/CLOUDFLARE_BUILD_CONFIG.md)
- [デプロイ前チェックリスト](deployment/DEPLOYMENT_CHECKLIST.md)
- [デプロイ後の動作確認](deployment/POST_DEPLOYMENT_VERIFICATION.md)
- [KVデプロイ](deployment/KV_DEPLOYMENT.md)
- [ORSデプロイ](deployment/ORS_DEPLOYMENT.md)
- [MCP Appsデプロイ](deployment/MCP_APPS_DEPLOYMENT.md)
- [MCP Appsデプロイ前チェックリスト](deployment/MCP_APPS_CHECKLIST.md)
- [リアルタイム車両追跡のデプロイ](REALTIME_DEPLOYMENT.md)
- [リアルタイム車両追跡のチェックリスト](REALTIME_DEPLOYMENT_CHECKLIST.md)

## 機能ごとの設計書

| 機能 | 要件定義 | 設計 | タスク |
| --- | --- | --- | --- |
| 時刻表検索 | [要件](../.kiro/specs/timetable-search/requirements.md) | [設計](../.kiro/specs/timetable-search/design.md) | [タスク](../.kiro/specs/timetable-search/tasks.md) |
| 双方向検索 | [要件](../.kiro/specs/bidirectional-route-support/requirements.md) | [設計](../.kiro/specs/bidirectional-route-support/design.md) | [タスク](../.kiro/specs/bidirectional-route-support/tasks.md) |
| 方向判定統合 | [要件](../.kiro/specs/direction-detection-integration/requirements.md) | [設計](../.kiro/specs/direction-detection-integration/design.md) | [タスク](../.kiro/specs/direction-detection-integration/tasks.md) |
| 時刻表方向情報表示 | [要件](../.kiro/specs/timetable-direction-display/requirements.md) | [設計](../.kiro/specs/timetable-direction-display/design.md) | [タスク](../.kiro/specs/timetable-direction-display/tasks.md) |
| 便の時刻表表示 | [要件](../.kiro/specs/trip-timetable-display/requirements.md) | [設計](../.kiro/specs/trip-timetable-display/design.md) | [タスク](../.kiro/specs/trip-timetable-display/tasks.md) |
| 運賃・時刻表の表示 | [要件](../.kiro/specs/fare-and-timetable-display/requirements.md) | [設計](../.kiro/specs/fare-and-timetable-display/design.md) | [タスク](../.kiro/specs/fare-and-timetable-display/tasks.md) |
| ユーザー操作機能強化 | [要件](../.kiro/specs/user-interaction-enhancements/requirements.md) | [設計](../.kiro/specs/user-interaction-enhancements/design.md) | [タスク](../.kiro/specs/user-interaction-enhancements/tasks.md) |
| バス停の地図表示 | [要件](../.kiro/specs/bus-stop-map-display/requirements.md) | [設計](../.kiro/specs/bus-stop-map-display/design.md) | [タスク](../.kiro/specs/bus-stop-map-display/tasks.md) |
| 地図表示の修正 | [要件](../.kiro/specs/map-display-fixes/requirements.md) | [設計](../.kiro/specs/map-display-fixes/design.md) | [タスク](../.kiro/specs/map-display-fixes/tasks.md) |
| 地図タイルのCSP修正 | [要件](../.kiro/specs/map-tile-csp-fix/requirements.md) | [設計](../.kiro/specs/map-tile-csp-fix/design.md) | [タスク](../.kiro/specs/map-tile-csp-fix/tasks.md) |
| ORS経路描画 | [要件](../.kiro/specs/ors-route-rendering/requirements.md) | [設計](../.kiro/specs/ors-route-rendering/design.md) | [タスク](../.kiro/specs/ors-route-rendering/tasks.md) |
| リアルタイム車両追跡 | [要件](../.kiro/specs/realtime-vehicle-tracking/requirements.md) | [設計](../.kiro/specs/realtime-vehicle-tracking/design.md) | [タスク](../.kiro/specs/realtime-vehicle-tracking/tasks.md) |
| 運行情報の表示強化 | [要件](../.kiro/specs/alert-enhancement/requirements.md) | [設計](../.kiro/specs/alert-enhancement/design.md) | [タスク](../.kiro/specs/alert-enhancement/tasks.md) |
| データ重複と車両状態の修正 | [要件](../.kiro/specs/data-duplication-and-vehicle-status-fix/requirements.md) | [設計](../.kiro/specs/data-duplication-and-vehicle-status-fix/design.md) | [タスク](../.kiro/specs/data-duplication-and-vehicle-status-fix/tasks.md) |
| データ構造最適化 | [要件](../.kiro/specs/data-structure-optimization/requirements.md) | [設計](../.kiro/specs/data-structure-optimization/design.md) | [タスク](../.kiro/specs/data-structure-optimization/tasks.md) |
| GTFS移行 | [要件](../.kiro/specs/gtfs-loader-migration/requirements.md) | [設計](../.kiro/specs/gtfs-loader-migration/design.md) | [タスク](../.kiro/specs/gtfs-loader-migration/tasks.md) |
| Cloudflare KVへのGTFS配置 | [要件](../.kiro/specs/cloudflare-kv-gtfs-deployment/requirements.md) | [設計](../.kiro/specs/cloudflare-kv-gtfs-deployment/design.md) | [タスク](../.kiro/specs/cloudflare-kv-gtfs-deployment/tasks.md) |
| 初期ローディング画面 | [要件](../.kiro/specs/initial-loading-screen/requirements.md) | [設計](../.kiro/specs/initial-loading-screen/design.md) | [タスク](../.kiro/specs/initial-loading-screen/tasks.md) |
| 多言語対応 | [要件](../.kiro/specs/multilingual-support/requirements.md) | [設計](../.kiro/specs/multilingual-support/design.md) | [タスク](../.kiro/specs/multilingual-support/tasks.md) |
| フッターページ | [要件](../.kiro/specs/footer-pages/requirements.md) | [設計](../.kiro/specs/footer-pages/design.md) | [タスク](../.kiro/specs/footer-pages/tasks.md) |
| Safari警告ダイアログ（廃止） | [要件](../.kiro/specs/safari-warning-dialog/requirements.md) | [設計](../.kiro/specs/safari-warning-dialog/design.md) | [タスク](../.kiro/specs/safari-warning-dialog/tasks.md) |
| 公開API | [要件](../.kiro/specs/public-api-endpoints/requirements.md) | [設計](../.kiro/specs/public-api-endpoints/design.md) | [タスク](../.kiro/specs/public-api-endpoints/tasks.md) |
| MCPサーバー | [要件](../.kiro/specs/mcp-server/requirements.md) | [設計](../.kiro/specs/mcp-server/design.md) | [タスク](../.kiro/specs/mcp-server/tasks.md) |
| MCP Apps | [要件](../.kiro/specs/mcp-apps/requirements.md) | [設計](../.kiro/specs/mcp-apps/design.md) | [タスク](../.kiro/specs/mcp-apps/tasks.md) |
| Cloudflare InsightsのCSP修正 | [要件](../.kiro/specs/csp-cloudflare-insights-fix/requirements.md) | [設計](../.kiro/specs/csp-cloudflare-insights-fix/design.md) | [タスク](../.kiro/specs/csp-cloudflare-insights-fix/tasks.md) |
| ディレクトリ再構成 | [要件](../.kiro/specs/directory-restructure/requirements.md) | [設計](../.kiro/specs/directory-restructure/design.md) | [タスク](../.kiro/specs/directory-restructure/tasks.md) |
| Wrangler開発環境 | [要件](../.kiro/specs/wrangler-dev-environment/requirements.md) | [設計](../.kiro/specs/wrangler-dev-environment/design.md) | [タスク](../.kiro/specs/wrangler-dev-environment/tasks.md) |
| AWS移行 | [要件](../.kiro/specs/aws-migration/requirements.md) | [設計](../.kiro/specs/aws-migration/design.md) | [タスク](../.kiro/specs/aws-migration/tasks.md) |

## 過去の記録

作成時点の内容で、今の構成とは異なる箇所があります。

- [ファイル構成](FILES_STRUCTURE.md)
- [ナビゲーションシステムの完成記録](NAVIGATION_COMPLETE.md)
- [時刻表検索機能のPR説明](PR_DESCRIPTION.md)
- [データ同期レポート](data_sync_report.md)
- [デプロイ準備の記録](deployment/DEPLOYMENT_READY.md)
- [デプロイステータス](deployment/DEPLOYMENT_STATUS.md)
- [MCPサーバーのタスク4.1実装レポート](mcp-server/task-4.1-implementation.md)
