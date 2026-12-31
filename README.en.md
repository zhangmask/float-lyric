# FloatLyric · A Windows music player with floating bilingual lyrics

[简体中文](README.md) · [繁體中文](docs/readme/README.zh-Hant.md) · **English** · [日本語](docs/readme/README.ja.md) · [한국어](docs/readme/README.ko.md) · [Tiếng Việt](docs/readme/README.vi.md) · [ไทย](docs/readme/README.th.md) · [Bahasa Indonesia](docs/readme/README.id.md) · [Bahasa Melayu](docs/readme/README.ms.md) · [Filipino](docs/readme/README.fil.md) · [မြန်မာ](docs/readme/README.my.md) · [ខ្មែរ](docs/readme/README.km.md) · [ລາວ](docs/readme/README.lo.md) · [Deutsch](docs/readme/README.de.md) · [Español](docs/readme/README.es.md) · [Français](docs/readme/README.fr.md) · [Italiano](docs/readme/README.it.md) · [Polski](docs/readme/README.pl.md) · [Português](docs/readme/README.pt.md) · [Русский](docs/readme/README.ru.md) · [हिन्दी](docs/readme/README.hi.md) · [Türkçe](docs/readme/README.tr.md) · [فارسی](docs/readme/README.fa.md) · [العربية](docs/readme/README.ar.md)

[Website](https://zhangmask.github.io/float-lyric/) · [Listening guide](https://zhangmask.github.io/float-lyric/guide/) · [Windows release](https://github.com/zhangmask/float-lyric/releases/tag/v0.1.3) · [Changelog](CHANGELOG.md) · [MIT](LICENSE)

**FloatLyric plays the recordings you already have and shows the original words alongside a translation.** Import an existing LRC or SRT, read the lines in time with the music, and open a floating subtitle window when you want to use another app. Listening does not need an API key.

![Development player showing a local album sleeve, bilingual captions and playback controls](website/previews/en.webp)

*Development preview with demonstration material, not the released v0.1.3 interface.*

## Download or build?

- **Released:** [v0.1.3 for Windows 10/11 x64](https://github.com/zhangmask/float-lyric/releases/tag/v0.1.3). The asset is `FloatLyric_0.1.3_x64-setup.exe`. It is unsigned; verify the project owner and version. WebView2 Runtime is required. There are no official macOS, Linux or mobile installers.
- **In v0.1.3:** play local audio, import LRC/SRT, edit text and cue times, view a desktop overlay and export LRC/SRT/TXT. The recognition workflow can look up track metadata on LRCLIB and fall back to your configured recognizer. Check settings before running a cloud job.
- **In the current source, not the published installer:** the refined listening toolbar, lyrics-only layout, floating-window settings, local cache and adjacent same-name LRC/SRT discovery, per-track confirmation before sending audio or text, and 33 translation target choices or a custom target. [Routing notes](docs/Local-First-Routing.md)

**Development service update:** AudioShake song lyric alignment is available with your own account key and provider credits (no bundled trial); the app retains source line timings. Endpoint-bound credential storage requires re-saving keys once after upgrading; a changed endpoint never reuses the old key. Recognition must return timestamps. The legacy OpenAI `whisper-1` supports the current format but is scheduled to retire on February 26, 2027. Local compatible endpoints require a separately installed service and model.

Verified with original synthetic fixtures: AudioShake timed originals, official DeepSeek Flash German-to-Arabic cloud text translation, and local compatible English-to-Chinese model translation. Use your own service credentials; cloud providers may charge. No bundled free cloud quota.

[API verification and configuration](docs/API-Verification.md): the native AudioShake adapter passed one synthetic recording test with timed lines, cache and SRT export. A separately installed local English-to-Chinese text model and official hosted DeepSeek Flash German-to-Arabic text translation also passed small synthetic-fixture tests. Other hosted text routes did not pass this verification round; model availability, quality and pricing cannot be inferred from a preset or a single test.

**Development preferences:** resume a previous position while paused, configure lyric display and floating lyrics, and use the offline mode to block external recognition/translation routes. Data controls include local folder import, subtitle export, sanitized diagnostics and backup. Backups contain library indexes, lyrics and portable settings, not audio or API keys; restore merges new entries without overwriting existing data or automatically opening paths from the backup.

**Development multilingual support:** 18 app interface languages (EN, Simplified/Traditional Chinese, Arabic RTL, ES, PT, DE, PL, RU, IT, FR, JA, KO, ID, VI, TH, MS, FIL), 33 lyric translation targets plus custom names (including Arabic, Spanish and Portuguese regional choices), and separate static-site sources for 24 languages and 48 pages. A source update is not a website deployment; none of these new UI capabilities is a claim about the v0.1.3 installer. The dedicated settings language lists show native names, representative or regional flag cues, and the selected state. Lists are grouped by English A–Z names, with Arabic and its regional variants at the end. Search by language name or code is local and never sends a query to a service. Switching interface language or target does not rewrite cached lyrics or send a paid request. Model coverage and dialect fluency vary. [Interface languages](docs/Interface-Languages.md) · [Translation targets](docs/Translation-Languages.md)

## A first listening session

1. Import a recording you have permission to use and start playback.
2. Add timed lyrics if you have them. An LRC supplies line starts; an SRT can also specify line ends. For a German recording with timed German words, translate the text rather than transcribing the recording again. The development version lets you select Arabic directly; model support and quality vary.
3. Compare the first, middle and last lines against the recording. A constant delay may need an offset; a different live take or radio edit usually needs different cues. Review the wording in the editor, then open the floating overlay or export a corrected subtitle file.

## Cost, privacy and limits

The MIT license covers the app, not music, lyrics or provider usage. It includes no catalog of recordings, automatic music downloads or sponsored cloud credits. Local playback and manually imported captions can run without cloud processing.

With cloud transcription, your chosen service receives the track; cloud translation sends text. Credentials are stored in the system credential store. For local processing, separately install and configure a [compatible transcription endpoint](tools/local-asr-server/README.md) and a local text model. Model weights and compute are not bundled.

## Build from source

On Windows, install Node.js 22+, stable Rust with the MSVC toolchain, the Visual Studio C++ desktop workload and WebView2. In the desired checkout, run `npm ci`, then `npm run tauri dev`. To build the installer, run `npm run tauri build`.

[Design notes](docs/Listening-Room.md) · [Historical tests and limitations](docs/TESTING-LOG.md) · [Technical manual from the earlier revision](https://github.com/zhangmask/float-lyric/blob/279d743e643cd57a7555528f3952893dfad8139b/README.md) · [Build the multilingual project site](website/README.md)
