# FloatLyric｜手元の音源で原詞と対訳を読む

[简体中文](../../README.md) · [繁體中文](README.zh-Hant.md) · [English](../../README.en.md) · **日本語** · [한국어](README.ko.md) · [Tiếng Việt](README.vi.md) · [ไทย](README.th.md) · [Bahasa Indonesia](README.id.md) · [Bahasa Melayu](README.ms.md) · [Filipino](README.fil.md) · [မြန်မာ](README.my.md) · [ខ្មែរ](README.km.md) · [ລາວ](README.lo.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Français](README.fr.md) · [Italiano](README.it.md) · [Polski](README.pl.md) · [Português](README.pt.md) · [Русский](README.ru.md) · [हिन्दी](README.hi.md) · [Türkçe](README.tr.md) · [فارسی](README.fa.md) · [العربية](README.ar.md)

歌詞は見つかったけれど、日本語訳がない。そんなときに、手元の音源を再生しながら原詞と訳を一行ずつ読める Windows プレーヤーです。別の作業をするときは、歌詞だけを小さなフローティングウィンドウに残せます。

[公式サイト](https://zhangmask.github.io/float-lyric/ja/) · [聴き方ガイド](https://zhangmask.github.io/float-lyric/ja/guide/)

[Windows版をダウンロード](https://github.com/zhangmask/float-lyric/releases/tag/v0.1.3) · v0.1.3 · Windows 10/11 x64 · 署名なしインストーラー

配布中の Windows 版は v0.1.3 です。表示言語18種・翻訳先33種の選択や言語検索は、現在のソースコード側の機能です。公開済みインストーラーの仕様とは異なります。

## まずは一曲から

1. **音楽ファイルを追加** 使用する権利のある音源を読み込みます。聴くだけなら配信アカウントやAPIキーは不要です。
2. **同期歌詞を読み込む** 同じ録音に対応するLRCやSRTがあれば、そのタイムスタンプを利用します。音声認識をやり直す必要はありません。
3. **原文と訳文を読む** 既存の訳文を使うか、テキスト翻訳サービスを設定します。確認後、歌詞を浮動ウィンドウに表示できます。

## ドイツ語の同期歌詞から日本語訳を作りたい

同じ録音の LRC があれば、時刻を保ったまま文字だけを翻訳します。歌声の再認識は不要です。冒頭と最後のサビを聴き比べ、後半だけずれるなら別のテイク用の歌詞でないか確認してください。修正後は LRC、SRT、TXT に書き出せます。

## インストール前に知っておきたいこと

**音楽や無料枠は付いていますか？** FloatLyricはMITライセンスの無料ソフトウェアです。音源・歌詞・モデル・APIキー・クラウド利用枠は付属せず、外部サービスは別途料金が発生することがあります。

**音源は外部に送信されますか？** ローカル再生と手動の字幕読み込みにクラウド処理は不要です。v0.1.3は曲の情報でLRCLIBを検索し、見つからなければ設定済みの音声認識サービスを利用する場合があります。翻訳サービスには文字が送られます。実行前に設定を確認してください。

**オフラインで使えますか？** ローカル再生と読み込み済みの字幕はオフラインでも利用できます。オフライン認識や翻訳には対応するローカルサービスとモデルの別途導入が必要です。

[翻訳先の言語](../Translation-Languages.md) · [API](../API-Verification.md) · [MIT](../../LICENSE) · [不具合を報告](https://github.com/zhangmask/float-lyric/issues)
