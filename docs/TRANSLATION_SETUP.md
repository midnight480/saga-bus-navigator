# お知らせの英訳

英語表示のとき、バス会社が配信する運行情報（お知らせ）を英語に訳して表示します。ボタンやメニューなどの固定の文言は `js/translations/` の `ja.json` と `en.json` にあり、この機能は使いません。

## 仕組み

```
画面 (js/alert-translator.js)
    ↓ GET /api/alert-translations （英語表示で、訳のないお知らせがあるときだけ）
Pages Functions (functions/api/alert-translations.ts)
    ├─ 配信中の alert.pb から文章を取り出す (functions/lib/alert-feed.ts)
    ├─ 保存済みの訳を KV（GTFS_DATA）から読む
    └─ なければ Workers AI で訳し、確認してから KV に保存する (functions/lib/alert-translation.ts)
```

- **文章は受け取りません**: 訳すのは配信中のお知らせだけです。他人に翻訳を使われないようにするためです。
- **一度しか訳しません**: 訳は60日間保存し、全員で使い回します。応答も1分間キャッシュします。
- **おかしな訳は使いません**: 日本語が残っている、時刻やURLが原文と違うなどの場合は採用せず、6時間は訳し直しません。
- **訳がなければ原文を表示します**: 訳を待つ間、訳せなかったとき、サーバーに接続できないときも同じです。
- 訳には機械翻訳であることを示し、日本語の原文も開けるようにしています。

## 設定

`wrangler.toml` の `[ai]`（binding `AI`）だけで動きます。APIキーは要りません。

ローカルの `wrangler pages dev` でも、翻訳は Cloudflare のアカウントで実行され、無料枠を使います。

## モデルと費用

`@cf/google/gemma-4-26b-a4b-it` を使います。2026年12月に実際のお知らせ3件で比べ、次の理由で選びました。

| モデル | 結果 |
| --- | --- |
| Gemma 4 26B | 3件とも正しく訳せた |
| GLM 4.7 Flash | 1件を訳さず返し、1件は発車の条件を逆に訳した |
| M2M100 1.2B | 地名やダイヤを誤訳した（佐賀空港 → Saigon Airport など） |

1件の翻訳に使うのは約3〜5ニューロンです。無料枠は1日10,000ニューロンで、超えると無料プランではエラーになり、原文を表示します。最新の条件は [Workers AI の料金](https://developers.cloudflare.com/workers-ai/platform/pricing/) を確認してください。

## 訳し方を変えるとき

1. 指示文やよく出る名前の訳は `functions/lib/alert-translation.ts` にあります。
2. 変更したら `functions/api/alert-translations.ts` の `TRANSLATION_VERSION` を上げます。上げないと、保存済みの古い訳が使われ続けます。

## 訳が出ないとき

`/api/alert-translations` を開き、`translations` にそのお知らせがあるかを確かめます。なければ、Cloudflare の Pages のログで `[Alert Translation` を探します。

- `[Alert Translation]`: 訳がおかしかったため採用しなかった
- `[Alert Translation Error]`: Workers AI か配信元でエラーが起きた（無料枠の超過を含む）
