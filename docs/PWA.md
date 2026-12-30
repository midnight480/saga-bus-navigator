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
| オフラインでの表示 | 未対応 | Service Worker がないため |
| プッシュ通知 | 未対応 | |

Android の Chrome は、バージョン108から Service Worker がなくてもインストールできます。オフラインで使えるようにする場合は、Service Worker が必要です。

## 名前やアイコンを変えるとき

1. `manifest.json` の `name`（正式名）、`short_name`（アイコンの下に出る名前）、`icons` を直す。
2. iPhone 用に `icons/apple-touch-icon.png` も差し替える。角はiPhoneが丸めるので、角丸や透明部分のない正方形の画像にする。
3. `display` は `standalone` のままにする。`browser` にすると、アプリではなくブックマークとして開く。
4. 下の「確認する」を行う。追加済みの端末では古い名前やアイコンが残ることがあるので、削除して追加し直す。

## 案内を変えるとき

- **文面**: `js/translations/ja.json` と `en.json` の `pwa_guide`（案内）、`modal` の `install_` で始まる項目（ヘルプの手順）
- **表示する条件**: iPhone か Android のブラウザで開いていて、「このメッセージは以降表示しない」を選んでいないとき。ホーム画面から起動したときは出さない。
- **iPhone の Safari**: 地図の表示についての警告を閉じた後に出す。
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
