# Interface languages

FloatLyric supports 18 UI languages: English, Simplified Chinese, Traditional Chinese,
standard Arabic (RTL), Spanish, Portuguese, German, Polish, Russian, Italian, French,
Japanese, Korean, Indonesian, Vietnamese, Thai, Malay and Filipino. Choose the native-name
language in **Display & motion → Interface language**. The secondary list offers
keyboard navigation, a selected checkmark, and a persistent back action.
System mode resolves the device/webview locale, with English as the fallback.

Interface language is a device-local presentation preference. It is remembered on
restart and synchronized to the detached lyrics window. It never changes stored lyrics,
song metadata, recognition language hints, translation targets, provider endpoints or
credentials, and is not included in portable data backups.

The separate **Lyrics → Target language** secondary list uses 33 canonical BCP 47 identifiers; regional/dialect
choices (including Arabic, Spanish and Portuguese) control the translation prompt.
Existing subtitle language labels are compared compatibly without rewriting original
lyrics, timestamps or cached translations. See [Translation languages](Translation-Languages.md).

The interface has 509 source message keys. All selectable dictionaries have exact
coverage and numbered interpolation placeholders. User-provided content, provider model
IDs, URLs and raw external technical error details are not machine-translated. App-owned
consent, validation, progress and known backend warnings are localized. Arabic mirrors
the interface; the music time axis stays left-to-right and lyric text follows its own
writing direction. Compact settings allow longer translations to wrap rather than clip.

Country flags are local, licensed SVGs from flag-icons (see the bundled license),
not emoji or downloaded at runtime. A flag identifies an explicit country variant or a representative visual navigation
cue. It does not infer a user’s nationality or change a language ID. Modern Standard
Arabic and Latin American Spanish use multi-country tiles; System and Custom use
neutral symbols. Both selection lists use stable English A–Z language groups,
with Arabic and its dialects together at the end (Custom remains separate).

Validation:
- `python qa/locale_dictionaries.test.py` (keys and placeholders)
- `python qa/interface_locale.py <evidence-dir> --chromium <chromium-path> --assert-clean`
- `python qa/interface_locale_switch.py <evidence-dir> --chromium <chromium-path>`
- `python qa/language_picker.py <evidence-dir> --chromium <chromium-path>` (nested lists, flags and keyboard/focus behavior)
- `python qa/language_search.py <evidence-dir> --chromium <chromium-path>` (local search, names/codes/dialects, keyboard, persistence and RTL)

Browser tests use synthetic lyric fixtures and abort all non-loopback requests.

Both nested language pages have a local search field. Search by native or English name, the current interface language’s localized name, a language code, or a known regional alias. Clearing a query restores the full ordered list without changing the current selection. Search text stays in memory and is never sent to a service.
