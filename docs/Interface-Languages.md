# Interface languages

FloatLyric supports 13 UI languages: English, Simplified Chinese, Traditional Chinese,
standard Arabic (RTL), Spanish, Portuguese, German, Polish, Russian, Italian, French,
Japanese and Korean. Choose the native-name language under **Display & motion**.
System mode resolves the device/webview locale, with English as the fallback.

Interface language is a device-local presentation preference. It is remembered on
restart and synchronized to the detached lyrics window. It never changes stored lyrics,
song metadata, recognition language hints, translation targets, provider endpoints or
credentials, and is not included in portable data backups.

The separate lyric target selector uses canonical BCP 47 identifiers; regional/dialect
choices (including Arabic, Spanish and Portuguese) control the translation prompt.
Existing subtitle language labels are compared compatibly without rewriting original
lyrics, timestamps or cached translations. See [Translation languages](Translation-Languages.md).

The interface has 504 source message keys. All selectable dictionaries have exact
coverage and numbered interpolation placeholders. User-provided content, provider model
IDs, URLs and raw external technical error details are not machine-translated. App-owned
consent, validation, progress and known backend warnings are localized. Arabic mirrors
the interface; the music time axis stays left-to-right and lyric text follows its own
writing direction. Compact settings allow longer translations to wrap rather than clip.

Validation:
- `python qa/locale_dictionaries.test.py` (keys and placeholders)
- `python qa/interface_locale.py <evidence-dir> --chromium <chromium-path> --assert-clean`
- `python qa/interface_locale_switch.py <evidence-dir> --chromium <chromium-path>`

Browser tests use synthetic lyric fixtures and abort all non-loopback requests.
