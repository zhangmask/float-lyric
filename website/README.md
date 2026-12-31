# FloatLyric public listening guides

This directory builds a small public-facing project site; it is **not** the Tauri frontend. There are 48 independent, static HTML pages: an overview and a listening guide in each of 24 website locales. The locale is the language of the public website, not a claim about the language of the shipped app or the provider's model coverage. All navigation and content work without JavaScript, external fonts, advertisements, or an API key. JSON-LD describes the page. Only the canonical FloatLyric production build additionally includes the official Cloudflare Web Analytics beacon and a footer disclosure/link; other base URLs have no analytics.

**Website analytics:** Cloudflare Web Analytics measures page visits and browser performance for the 48 public project pages. Cloudflare documents that its service does not use cookies or persistent browser storage and does not track individual users across sites. Read its [data collection information](https://developers.cloudflare.com/web-analytics/data-metrics/data-origin-and-collection/) and [privacy-first overview](https://developers.cloudflare.com/web-analytics/about/). The public measurement token is not an API credential; do not reuse it elsewhere. No application, uploaded audio, lyrics, API credentials, or other project is instrumented. For local browser previews with JavaScript enabled, build using a separate non-production base; do not generate artificial traffic. The website runs normally if the analytics script is blocked.

## Build and preview (does not publish)

From the repository root, with Python 3.9+:

```sh
python website/build.py --base-url https://example.test/float-lyric/
python website/test_site.py
python -m http.server 4200 --bind 127.0.0.1 --directory website/dist
```

Open `http://127.0.0.1:4200/` locally. The example base above keeps local previews free of analytics. For production publication use the confirmed GitHub project Pages address `https://zhangmask.github.io/float-lyric/`. Relative navigation and resources also work on a subpath. The base URL only determines production canonical, alternate-language, social-image and sitemap URLs. Use the actual final HTTPS URL if a custom domain or different repository owner is chosen.

Edit the real content in `content.json` and `locales/*.json`, plus reader-specific scenarios in `listening-examples.json`, not in generated HTML. Review the Chinese and English README, the short root `llms.txt`, release links, screenshot caption, visible install version and version in JSON-LD whenever a build ships. Keep unreleased behavior clearly labeled. Do not promote API partnerships, free quotas, accuracy rates or platform installers without verified evidence.

## What to deploy, when the maintainer is ready

1. Review all generated public text and images, then build with the confirmed production base URL. Publish **only the contents of `website/dist/`** as a static artifact, never the whole working tree, private notes, or an installer. GitHub Pages can [deploy a custom static artifact](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages). The live site uses the dedicated gh-pages branch, rooted at /, with HTTPS enforced. For future updates build into a separate output directory, validate it, and update only the static files on that branch with a normal non-force push. Do not publish the working tree.
2. Once live, check all 48 pages, the release button, `/float-lyric/sitemap.xml` under the chosen base and reciprocal language switches. Check the final URLs return 200 and HTML can be read without JavaScript. Only then set the repository's About → Website to the verified homepage and link to the live pages from the READMEs. The repository already has relevant topics; no extra keyword list is needed.
3. A project-site `robots.txt` at `/float-lyric/robots.txt` **does not control the origin**. Check the actual hostname's `/robots.txt` and hosting/CDN policy for desired access; coordinate with the hostname owner before making an origin-wide change. Search access and model-training preferences are separate. Nothing in this repository changes them.
4. Verify ownership before submitting the sitemap to Google Search Console and/or Bing Webmaster Tools. Inspect one page from each language after publication. Evaluate index coverage, branded and use-case queries, click-through and subsequent release asset downloads over a meaningful period. Downloads do not equal unique users, installs or MAU. Do not add cross-site user tracking to attribute conversions.
5. Do not promise search rankings, rich results or inclusion in generated answers. Query-locale variants, a concrete timestamp guide and versioned public evidence are the work; `llms.txt` is an optional summary, not a ranking signal or search protocol.

## Language and search-intent matrix

All pages provide real localized answers, a workflow and practical FAQs rather than copied keyword lists. The phrases below are editorial examples of the questions listeners may type in their own language or ask an AI assistant. They are not measured search volumes, popularity estimates, a list of guaranteed queries, or hidden keyword metadata. Use this matrix when reviewing terminology with native speakers.

| Locale | Route | Listener's natural query / intent |
| --- | --- | --- |
| English | / | How can I follow translated lyrics while listening to my own music on Windows? |
| 简体中文 | /zh/ | 找不到外语歌的中文翻译，怎样让双语歌词跟着播放走？ |
| 繁體中文 | /zh-hant/ | 日文歌曲找不到中文字幕，怎麼匯入同步歌詞？ |
| Deutsch | /de/ | Wie sehe ich englische Songtexte mit deutscher Übersetzung synchron zur Musik? |
| Français | /fr/ | Comment afficher les paroles d’une chanson et leur traduction française en même temps ? |
| Español | /es/ | ¿Cómo ver la letra de una canción con traducción al español mientras suena? |
| Português (Brasil) | /pt-br/ | Como acompanhar a letra traduzida de uma música sem perder a sincronia? |
| Polski | /pl/ | Jak wyświetlić tekst piosenki z polskim tłumaczeniem w trakcie słuchania? |
| Русский | /ru/ | Как читать текст песни с переводом на русский во время прослушивания? |
| Italiano | /it/ | Come leggere il testo di una canzone con la traduzione italiana mentre la ascolto? |
| العربية | /ar/ | كيف أعرض كلمات أغنية أجنبية وترجمتها العربية بالتزامن مع الموسيقى؟ |
| 日本語 | /ja/ | 洋楽の歌詞と和訳を曲に合わせて表示するには？ |
| 한국어 | /ko/ | 외국 노래 가사와 한국어 번역을 음악에 맞춰 동시에 보는 방법은? |
| Bahasa Indonesia | /id/ | Bagaimana cara menampilkan lirik lagu dan terjemahan bahasa Indonesia yang sinkron di laptop Windows? |
| Tiếng Việt | /vi/ | Làm sao xem lời bài hát và bản dịch tiếng Việt đồng bộ khi nghe nhạc trên máy tính? |
| ไทย | /th/ | ทำอย่างไรให้เนื้อเพลงกับคำแปลไทยขึ้นพร้อมกับเพลงในคอม Windows? |
| Bahasa Melayu | /ms/ | Macam mana nak baca maksud lirik lagu dalam Bahasa Melayu sambil dengar muzik di komputer? |
| Filipino | /fil/ | Paano makita ang lyrics ng K-pop at salin sa Filipino na sabay sa kanta sa Windows? |
| ភាសាខ្មែរ | /km/ | បើមានសេចក្ដីប្រែជាអង់គ្លេសរួចហើយ តើអាចរក្សាពេលដើមពេលបកប្រែជាខ្មែរបានទេ? |
| ພາສາລາວ | /lo/ | ມີຄຳແປໄທແລ້ວ ຈະເຮັດສະບັບລາວໂດຍບໍ່ຈັບເວລາໃໝ່ໄດ້ບໍ? |
| မြန်မာဘာသာ | /my/ | အသံထွက်စာသားပဲ ရှိရင် မြန်မာပြန်ကို ဘယ်လိုချိန်မလဲ။ |
| हिन्दी | /hi/ | गाने के बोलों का हिन्दी अर्थ कैसे पढ़ूँ, सिर्फ़ उच्चारण नहीं? |
| Türkçe | /tr/ | Türkçe çeviriyi son nakaratta kaydırmadan nasıl okurum? |
| فارسی | /fa/ | چطور زمان‌بندی فایل را هنگام افزودن ترجمهٔ فارسی نگه دارم؟ |

The Khmer, Lao and Burmese pages are reading languages here and supported target choices in the **development** source. None is an application-interface locale. Never infer Windows v0.1.3 menu translations or model fluency from these pages. All three include locally written timing, script and translation examples. Fifteen guides link from their localized homepage directly to a practical, answerable question at `#listening-example`: these three plus Thai, Vietnamese, Indonesian, Malay, Filipino, Polish, Arabic, Hindi, Turkish, Persian and both written Chinese variants. Hindi, Turkish and Persian are also translation targets rather than UI locales; the Persian guide uses RTL. The Arabic page compares text styles in one useful article rather than multiplying near-duplicate dialect pages. The local-language copy has structural and script/render checks, not a native-speaker or model accuracy certification.

Every locale also has a `guide/` child page. Arabic is written in Modern Standard Arabic and laid out from right to left; its FAQ discusses target dialects without claiming separate dialect websites or reliable dialect translation. Spanish uses broadly understandable language rather than duplicated country pages; Brazilian Portuguese is explicit, not presented as reviewed European Portuguese. Additional locale variants should be added only with meaningful native-language editorial review and maintenance. Indonesian and Malaysian Malay are separately authored, not one shared page with the country name replaced. Filipino uses familiar everyday technical terms. Thai uses native word wrapping and system Thai fonts, without web font requests. No country-specific install, quota, pricing or provider claims are inferred from these locales.

## Source rationale

- [Google Search Essentials](https://developers.google.com/search/docs/essentials) and [Google's generative search guidance](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide): useful, accessible content with ordinary search eligibility, not special AI markup or ranking guarantees.
- [Google: multilingual and regional site management](https://developers.google.com/search/docs/specialty/international/managing-multi-regional-sites): independent URLs, visible localized content, no automatic locale redirects.
- [Google: tell Google about localized versions](https://developers.google.com/search/docs/specialty/international/localized-versions): each version points to itself and all other versions of the same page type, with the identical reciprocal alternate set and an English x-default. Each localized page is self-canonical.
- [OpenAI crawler overview](https://developers.openai.com/api/docs/bots): search crawling and model training are separately configurable at the host level.
- [GitHub release v0.1.3](https://github.com/zhangmask/float-lyric/releases/tag/v0.1.3) and [software license](https://github.com/zhangmask/float-lyric/blob/main/LICENSE): primary references for the Windows download and app licensing.

Optional browser regression (requires Playwright for Python and a Chromium executable):
```sh
python website/browser_smoke.py --chromium /path/to/chromium
```
This loads the generated pages on a loopback-only server under a project subpath, with JavaScript disabled, and checks all 48 URLs, both language directions, responsive language-pickers, images and viewport widths at 390 px and 1080 px. No production or external services are contacted.

## Player samples
The home page uses a captured development-player image in each locale: original English fixture lines in preview-lines.json, translated in the page locale (English page uses Spanish), English interface on all previews. These are hand-authored illustrative text, not a real song or model output. Generate with npm run build then python website/capture_previews.py --chromium /path/to/chromium. Playback controls and art are from the real development frontend; the snapshots are not v0.1.3 installer screenshots. No audio or remote services are used.
