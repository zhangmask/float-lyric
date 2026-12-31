# 浮詞 FloatLyric｜讓本機音樂有同步雙語歌詞

[简体中文](../../README.md) · **繁體中文** · [English](../../README.en.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Tiếng Việt](README.vi.md) · [ไทย](README.th.md) · [Bahasa Indonesia](README.id.md) · [Bahasa Melayu](README.ms.md) · [Filipino](README.fil.md) · [မြန်မာ](README.my.md) · [ខ្មែរ](README.km.md) · [ລາວ](README.lo.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Français](README.fr.md) · [Italiano](README.it.md) · [Polski](README.pl.md) · [Português](README.pt.md) · [Русский](README.ru.md) · [हिन्दी](README.hi.md) · [Türkçe](README.tr.md) · [فارسی](README.fa.md) · [العربية](README.ar.md)

有喜歡的外語歌，卻找不到繁體中文歌詞？把自己的音檔與對應字幕放進浮詞。播放器保留原文，譯文跟著同一句出現；不必把原本的曲庫換成另一個串流服務。

[官方網站](https://zhangmask.github.io/float-lyric/zh-hant/) · [聽歌指南](https://zhangmask.github.io/float-lyric/zh-hant/guide/)

[下載 Windows 版](https://github.com/zhangmask/float-lyric/releases/tag/v0.1.3) · v0.1.3 · Windows 10/11 x64 · 未簽署的安裝程式

下載頁提供的是 Windows v0.1.3；18 種介面語言、33 個歌詞翻譯目標和搜尋語言功能屬於目前的原始碼，不代表舊安裝檔也有。

## 把歌詞留在音樂旁邊

1. **先加入音樂** 匯入有權使用的音樂檔案。單純播放不必登入或設定雲端服務。
2. **匯入同步歌詞** 選擇同一錄音版本的 LRC 或 SRT，先保留原本的時間戳記。
3. **顯示原文與譯文** 可沿用既有翻譯，或自行設定文本翻譯服務；校對後使用桌面懸浮窗。

## 我的 LRC 只有日文，能直接看中文嗎？

可以先沿用時間碼，只將文字交給支援繁體中文的翻譯模型。若現場版前奏較長，請核對副歌和結尾，不要只把第一行移到拍點上。校正後可匯出 LRC、SRT 或純文字。

## 下載前先了解

**需要付費或註冊嗎？** 軟體採 MIT 授權，沒有附贈歌曲、歌詞、模型、雲端帳號或額度。自行使用的辨識與翻譯服務可能計費。

**沒有網路可以聽嗎？** 本機播放與已匯入的歌詞不需連網。離線辨識或翻譯須另行設定相容的本機服務，並非內建模型。

**音樂會被上傳嗎？** v0.1.3 可用曲目資料查詢 LRCLIB，未命中後可能將音訊傳給設定的辨識服務；文字翻譯服務接收歌詞。請先檢查設定。開發版會先查本機資料，對外傳送前逐首確認。

[譯文語言](../Translation-Languages.md) · [API](../API-Verification.md) · [MIT](../../LICENSE) · [回報問題](https://github.com/zhangmask/float-lyric/issues)
