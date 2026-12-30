# 開発ガイド

開発環境の準備から、データ更新、テスト、デプロイまでの手順です。仕組みの説明は [アーキテクチャ](ARCHITECTURE.md) にあります。

## 目次

1. [セットアップ](#セットアップ)
2. [プロジェクト構成](#プロジェクト構成)
3. [時刻表データの更新](#時刻表データの更新)
4. [Pages Functions の開発](#pages-functions-の開発)
5. [テスト](#テスト)
6. [開発の進め方](#開発の進め方)
7. [デプロイ](#デプロイ)

## セットアップ

### 前提条件

- Node.js 22.22.2以上、24.15以上、または26以上（開発用ライブラリの動作条件）
- npm

### 手順

```bash
# リポジトリをクローン
git clone https://github.com/midnight480/saga-bus-navigator.git
cd saga-bus-navigator

# 依存関係をインストール（wranglerを含む）
npm install

# GTFSデータを配置
# ./dataディレクトリにsaga-current.zipまたはsaga-YYYY-MM-DD.zip形式のGTFSファイルを配置

# 開発サーバーを起動（Cloudflare Pages互換環境）
npm run dev
```

ブラウザで `http://localhost:8788` を開きます。

### 開発環境について

開発環境では `wrangler pages dev` を使用しています。これにより、本番環境（Cloudflare Pages）とほぼ同じ環境でローカル開発が可能です。

**主な利点:**
- **Pages Functions の動作確認**: `/functions` ディレクトリ配下のサーバーサイド処理をローカルで実行・テスト可能
- **本番環境との一致**: Cloudflare Pages と同じルーティング・ミドルウェア動作
- **Cloudflare 固有機能のテスト**: 環境変数、KV、D1 などの機能をローカルでテスト可能
- **デプロイ前の動作確認**: 本番環境にデプロイする前に正確な動作確認が可能

**開発サーバーの動作:**
- ポート番号: `8788`（デフォルト）
- 静的ファイル配信: ルートディレクトリの HTML、CSS、JavaScript などを配信
- Pages Functions 実行: `/functions` ディレクトリ配下の TypeScript/JavaScript ファイルを自動検出して実行
- ホットリロード: ファイル変更時に自動的に再読み込み

### GTFSデータの取得

GTFSデータは以下から取得できます：

- [佐賀県のオープンデータ](http://opendata.sagabus.info/)
- データ形式: GTFS標準形式（ZIP圧縮）
- 更新頻度: ダイヤ改正時

## プロジェクト構成

```
saga-bus-navigator/
├── index.html         # 画面全体のHTML
├── manifest.json      # PWA設定
├── _headers           # セキュリティヘッダー（CSPなど）
├── wrangler.toml      # Cloudflare Pages（KV・D1・Workers AI）の設定
├── css/               # スタイルシート
├── js/                # 画面側のJavaScript
│   ├── i18n/          # 多言語対応
│   └── translations/  # 翻訳データ
├── functions/         # Pages Functions（REST API・MCP・プロキシ）
├── mcp-server/        # MCPサーバー（Docker）
├── scripts/           # GTFSの前処理・KVへのアップロードなど
├── data/              # GTFSデータ（saga-current.zip）と名称の対応表
│   └── processed/     # 前処理で作るJSON（Git管理外）
├── icons/             # アイコン
├── tests/             # 単体テスト
├── e2e/               # E2Eテスト
├── docs/              # ドキュメント
└── .kiro/specs/       # 機能ごとの要件定義・設計・タスク
```

## 時刻表データの更新

### Cloudflare KVを使用した更新（推奨）

REST APIとMCPは、Cloudflare KVに置いたGTFSデータを使います。詳細は[KVデプロイメントガイド](deployment/KV_DEPLOYMENT.md)を参照してください。

1. 最新のGTFSデータ（saga-YYYY-MM-DD.zip）をダウンロード
2. `./data/`ディレクトリに配置
3. GTFS前処理を実行:
   ```bash
   node scripts/gtfs_to_json.js
   ```
4. KVにアップロード:
   ```bash
   node scripts/upload_to_kv.js
   ```
5. Gitにコミット＆プッシュ（自動デプロイ）

### ローカル開発環境での更新

1. 最新のGTFSデータ（saga-YYYY-MM-DD.zip）をダウンロード
2. `./data/`ディレクトリに配置
3. ファイル名を`saga-current.zip`にリネーム（推奨）
4. 事前処理済みJSONファイルを生成（推奨）:
   ```bash
   npm run preprocess
   ```
5. アプリケーションを再読み込み

読み込みの順番は [アーキテクチャ](ARCHITECTURE.md#時刻表データの読み込み)、前処理の詳細は [GTFSデータの事前処理ガイド](GTFS_PREPROCESSING.md) を参照してください。

## Pages Functions の開発

### Pages Functions とは

Pages Functions は Cloudflare Pages でサーバーサイド処理を実行する機能です。`/functions` ディレクトリ配下に TypeScript または JavaScript ファイルを配置することで、API エンドポイントを作成できます。

### ディレクトリ構造

```
functions/
├── api/
│   ├── alert.ts      # /api/alert（GTFS-Realtime 運行情報のプロキシ）
│   ├── route.ts      # /api/route（GTFS-Realtime 運行予測 TripUpdates のプロキシ）
│   ├── vehicle.ts    # /api/vehicle（GTFS-Realtime 車両位置のプロキシ）
│   ├── health.ts     # /api/health
│   ├── mcp.ts        # /api/mcp（MCP Apps）
│   ├── alert-translations.ts # /api/alert-translations（お知らせの英訳）
│   ├── favorites.ts  # /api/favorites（お気に入りのバックアップ）
│   ├── stops/        # /api/stops/search, /api/stops/first-last
│   └── routes/       # /api/routes/search, /api/routes/first-last
├── lib/              # API・MCP 共通の処理
├── tests/            # Functions の単体テスト
├── package.json      # Functions 用の依存関係
└── tsconfig.json     # TypeScript 設定
```

### エンドポイントの作成

ファイルパスが URL パスに対応します：

- `functions/api/alert.ts` → `/api/alert`
- `functions/api/route.ts` → `/api/route`
- `functions/api/vehicle.ts` → `/api/vehicle`

### 基本的な実装例

```typescript
// functions/api/example.ts
export async function onRequest(context) {
  return new Response(JSON.stringify({ message: "Hello from Pages Functions!" }), {
    headers: {
      "Content-Type": "application/json",
    },
  });
}
```

### ローカルでのテスト

1. 開発サーバーを起動:
   ```bash
   npm run dev
   ```

2. ブラウザまたは curl でエンドポイントにアクセス:
   ```bash
   curl http://localhost:8788/api/example
   ```

3. ファイルを編集すると自動的に再読み込みされます

### 依存関係の管理

Pages Functions 用の依存関係は `functions/package.json` で管理します：

```bash
cd functions
npm install <package-name>
```

### デバッグ

開発サーバーのコンソール出力でエラーやログを確認できます：

```bash
npm run dev
# コンソールに Pages Functions のログが表示されます
```

### 本番環境へのデプロイ

`main` ブランチにマージすると、Cloudflare Pages が自動的に Pages Functions をデプロイします。ローカルで動作確認してからデプロイすることで、本番環境でのエラーを防げます。

## テスト

### 単体テスト

```bash
# テストを実行
npm test

# ウォッチモード
npm run test:watch

# Pages Functions / MCPサーバーのテスト（先に各ディレクトリで npm install）
npm run test:functions
npm run test:mcp

# 上の3つをまとめて実行
npm run test:all
```

### E2Eテスト

E2Eテストは開発サーバー（`http://localhost:8788`）に対して実行されます。

```bash
# E2Eテストを実行
npm run test:e2e

# UIモードで実行
npm run test:e2e:ui
```

**注意**: E2Eテストを実行する前に、別のターミナルで開発サーバーを起動しておく必要があります：

```bash
# ターミナル1: 開発サーバーを起動
npm run dev

# ターミナル2: E2Eテストを実行
npm run test:e2e
```

詳しくは [E2Eテスト実行ガイド](../e2e/README.md) を参照してください。

## 開発の進め方

### コード品質

```bash
# ESLintでチェック
npm run lint

# Prettierでフォーマット
npm run format
```

### ブランチ戦略

- `main`: 本番環境（マージで自動デプロイ）
- 作業ブランチ: `feature/*`、`fix/*`、`data/*`（GTFS更新）など

### 更新履歴の書き方

ヘルプの「更新履歴」の内容は `js/update-history.js` にあります。利用者に見える変更（機能追加、表示の変更、不具合の修正、時刻表の更新）をするときは、同じプルリクエストで書き足します。

- 新しい日付を一番上に置く。同じ日の変更は、同じ日付の `items` にまとめる
- `ja` と `en` の両方を、1〜2行で書く
- 内部の改修、テスト、文書だけの変更は載せない

### 開発フロー

1. `main`ブランチから作業ブランチを作成
2. 機能を実装
3. テストを実行
4. プルリクエストを作成し、`main`ブランチにマージ
5. 自動的に本番環境にデプロイ

## デプロイ

### Cloudflare Pagesへのデプロイ

詳細は [DEPLOYMENT.md](deployment/DEPLOYMENT.md) を参照してください。

#### 簡易手順

1. Cloudflare Pagesプロジェクトを作成
2. GitHubリポジトリと連携
3. ビルド設定:
   - Framework preset: `None`
   - Build command: （空欄）
   - Build output directory: `/`
4. カスタムドメインを設定: `bus.saga-city.link`
5. 自動デプロイを有効化
