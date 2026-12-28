# アイコンファイル

このディレクトリには、PWA対応のためのアイコンファイルが含まれています。

## ファイル一覧

- `icon.svg` - 元データ（編集するのはこのファイル）
- `saga_bus_app_icon.png` - 1024x1024px
- `icon-512.png`、`icon-192.png` - PWA用
- `icon-maskable-512.png` - Android用（円形などに切り抜かれても絵柄が欠けないよう余白を広く取ったもの）
- `apple-touch-icon.png` - 180x180px（iOS用）
- `favicon-32x32.png`、`favicon-16x16.png`、`favicon.ico` - ブラウザタブ用

## アイコンの変更方法

1. `icon.svg` を編集し、512x512pxのPNGとして `icon-512.png` と `icon-maskable-512.png` に書き出す
2. `./icons/generate-icons.sh` で `icon-512.png` から残りのサイズを作る

`generate-placeholder-icon.sh` は「BUS」の文字だけの仮アイコンで上書きするため、通常は使いません。

## 必要な環境

- ImageMagick（アイコンのリサイズに使用）

### ImageMagickのインストール

**macOS:**
```bash
brew install imagemagick
```

**Ubuntu/Debian:**
```bash
sudo apt-get install imagemagick
```

## デザイン

- 佐賀のシンボルである熱気球に、かごの代わりにバスを吊り下げた絵柄
- 背景はアプリのテーマカラー（#0b6e5f）
- 小さく表示しても判別できるよう、文字は入れない
