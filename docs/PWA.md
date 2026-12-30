# PWA対応の手順書

佐賀バスナビを、スマートフォンのホーム画面からアプリのように起動できるようにするための設定と、確認の手順です。使う人向けの追加方法は[使い方ガイド](USER_GUIDE.md#ホーム画面に追加する)にあります。

## 今の対応状況

| 項目 | 状況 | 場所 |
| --- | --- | --- |
| HTTPS での配信 | 対応済み | Cloudflare Pages |
| アプリの名前・起動先・表示方法 | 対応済み | `manifest.json` |
| Android 用のアイコン（192px、512px、マスク可能） | 対応済み | `manifest.json`、`icons/` |
| iPhone 用のアイコン | 対応済み | `index.html` の `apple-touch-icon` |
| 初めて開いた人への案内 | 対応済み | `js/pwa-guide.js` |
| オフラインでの表示 | 未対応 | Service Worker は通知の受け取りだけに使い、画面やデータを保存しないため |
| プッシュ通知 | 対応済み（乗車10分前、降車の1つ前） | `sw.js`、`js/trip-reminder.js`、`functions/api/push.ts`、`push-worker/` |

Android の Chrome は、バージョン108から Service Worker がなくてもインストールできます。オフラインで使えるようにする場合は、`sw.js` に保存の処理を加える必要があります。

## プッシュ通知の仕組み

1. 追跡画面で「乗車10分前に通知する」か「降車の1つ前で通知する」をオンにすると、`js/trip-reminder.js` が通知の許可を求め、購読の情報と便の時刻を `/api/push` に送ります。
2. `functions/api/push.ts` は、内部の接続（`wrangler.toml` の `PUSH`）で `push-worker/` の Worker に渡します。Pages の中には Durable Objects を置けないため、Worker を分けています。
3. Worker は端末ごとに予約を保存し、時刻になると運行情報を調べて送ります（下の「送る時刻」）。すべて送り終えるか取り消すと、購読の情報を消します。
4. `sw.js` が受け取り、通知の文章を作って表示します。

### 送る時刻

- **乗車10分前**: 時刻表の出発時刻の10分前に1回送ります。遅れは文面で伝えます。
- **降車の1つ前**: 1つ前の停留所に着く予定の10分前から位置を調べ始め、近づくほど間隔を短くし（2分〜15秒）、着く約30秒前に1回送ります。
  - 配信される位置は数十秒古いため、その分も進んだとみなして見積もります。着いた記録を待つと、降りる停留所に間に合わないことがあります。
  - 位置が分からない、3分より古い、路線から離れている、到着の記録と食い違う場合は、時刻表と遅れから推定し、そのことを文面に書きます。
  - 降りる停留所に着いた記録があれば送りません。時刻表の2時間後まで着かなければ、やめます。
  - 乗った次の停留所で降りる場合は、乗った時点が1つ前になるため、設定できません。

iPhone では iOS 16.4 以降で、ホーム画面に追加したアプリから開いたときだけ使えます。

### Worker の配置

Worker は自動では配置されません。`push-worker/` を変えたときは、Pages に反映する前に次を実行します。

```bash
cd push-worker
npx wrangler deploy
```

通知用の鍵は、Worker の `VAPID_PRIVATE_JWK` に P-256 の秘密鍵（JWK 形式の JSON）として登録してあります。鍵を変えると、登録済みの端末には予約し直すまで届かなくなります。

## 名前やアイコンを変えるとき

1. `manifest.json` の `name`（正式名）、`short_name`（アイコンの下に出る名前）、`icons` を直す。
2. iPhone 用に `icons/apple-touch-icon.png` も差し替える。角はiPhoneが丸めるので、角丸や透明部分のない正方形の画像にする。
3. `display` は `standalone` のままにする。`browser` にすると、アプリではなくブックマークとして開く。
4. 下の「確認する」を行う。追加済みの端末では古い名前やアイコンが残ることがあるので、削除して追加し直す。

## 案内を変えるとき

- **文面**: `js/translations/ja.json` と `en.json` の `pwa_guide`（案内）、`modal` の `install_` で始まる項目（ヘルプの手順）
- **表示する条件**: iPhone か Android のブラウザで開いていて、「このメッセージは以降表示しない」を選んでいないとき。ホーム画面から起動したときは出さない。
- **もう一度表示する**: ブラウザの localStorage から `hidePwaGuide` を消す。

## 確認する

1. パソコンの Chrome で開き、開発者ツールの「Application」→「Manifest」で、名前とアイコンが表示され、エラーがないことを見る。
2. Android の Chrome と iPhone の Safari で、[使い方ガイド](USER_GUIDE.md#ホーム画面に追加する)の手順どおりに追加する。
3. ホーム画面から起動し、次を確かめる。
   - アドレスバーが出ない
   - 画面下のメニューが、iPhone のホームバーと重ならない
   - 案内が出ない
   - 経路検索、地図、お気に入りが使える

案内の自動テストは `tests/pwa-guide.test.js` と `e2e/test-pwa-guide.spec.js` です。実際の端末での追加は自動では確かめられません。

## iPhone での注意

- お気に入りの保存先（localStorage）は、Safari とホーム画面のアプリで別になる。引き継ぐには、お気に入りのバックアップを使う。
- ホーム画面のアプリには、ブラウザの「戻る」や共有のボタンがない。画面を増やすときは、閉じる・戻る操作を画面の中に用意する。

## やらないこと

App Store と Google Play での配信は予定していません。Android アプリに包む方法（Trusted Web Activity）は、配信する場合に検討します。

## 参考

- [プログレッシブウェブアプリ（MDN）](https://developer.mozilla.org/ja/docs/Web/Progressive_web_apps)
- [AndroidのPWA対応状況を調査（OPS-In）](https://ops-in.com/blog/android-pwa-support/)
- [PWAとは？（Spice Factory）](https://spice-factory.co.jp/tips/what-is-pwa/)
- [iOSの不完全なPWAと戦った記録（Gaji-Labo）](https://www.gaji.jp/blog/2024/07/26/20262/)
- [iOSのPWA対応時に気をつけるべきこと（Qiita、2021年の記事）](https://qiita.com/zprodev/items/e5db743727c5722874cb)
- [Android アプリで PWA を使う（web.dev）](https://web.dev/articles/using-a-pwa-in-your-android-app?hl=ja)
