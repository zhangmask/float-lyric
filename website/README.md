# FloatLyric public listening guides

This directory builds a small public-facing project site; it is **not** the Tauri frontend. There are four independent, static HTML pages: English and simplified Chinese overviews and listening guides. They work without JavaScript or fonts, trackers, advertisements, third-party requests, or an API key. The only script element contains descriptive JSON-LD, not executable code.

## Build and preview (does not publish)

From the repository root, with Python 3.9+:

```sh
python website/build.py --base-url https://zhangmask.github.io/float-lyric/
python website/test_site.py
python -m http.server 4200 --bind 127.0.0.1 --directory website/dist
```

Open `http://127.0.0.1:4200/` locally. The URL supplied to the build command is the *proposed* GitHub project Pages address, not a claim that the site is live. Relative navigation and resources also work on a subpath. The base URL only determines production canonical, alternate-language, social-image and sitemap URLs. Use the actual final HTTPS URL if a custom domain or different repository owner is chosen.

Edit the real content in `content.json`, not in generated HTML. Review the Chinese and English README, the short root `llms.txt`, release links, screenshot caption, visible install version and version in JSON-LD whenever a build ships. Keep unreleased behavior clearly labeled. Do not promote API partnerships, free quotas, accuracy rates or platform installers without verified evidence.

## What to deploy, when the maintainer is ready

1. Review all generated public text and images, then build with the confirmed production base URL. Publish **only the contents of `website/dist/`** as a static artifact, never the whole working tree, private notes, or an installer. GitHub Pages can [deploy a custom static artifact](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages). No deployment workflow or publication is enabled by these changes.
2. Once live, check all four pages, the release button, `/float-lyric/sitemap.xml` under the chosen base and both language switches. Check the final URLs return 200 and HTML can be read without JavaScript. Only then set the repository's About → Website to the verified homepage and link to the live pages from the READMEs. The repository already has relevant topics; no extra keyword list is needed.
3. A project-site `robots.txt` at `/float-lyric/robots.txt` **does not control the origin**. Check the actual hostname's `/robots.txt` and hosting/CDN policy for desired access; coordinate with the hostname owner before making an origin-wide change. Search access and model-training preferences are separate. Nothing in this repository changes them.
4. Verify ownership before submitting the sitemap to Google Search Console and/or Bing Webmaster Tools. Inspect one page from each language after publication. Evaluate index coverage, branded and use-case queries, click-through and subsequent release asset downloads over a meaningful period. Downloads do not equal unique users, installs or MAU. Do not add cross-site user tracking to attribute conversions.
5. Do not promise search rankings, rich results or inclusion in generated answers. Query-locale variants, a concrete timestamp guide and versioned public evidence are the work; `llms.txt` is an optional summary, not a ranking signal or search protocol.

## Source rationale

- [Google Search Essentials](https://developers.google.com/search/docs/essentials) and [Google's generative search guidance](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide): useful, accessible content with ordinary search eligibility, not special AI markup or ranking guarantees.
- [Google: tell Google about localized versions](https://developers.google.com/search/docs/specialty/international/localized-versions): each version points to itself and the other language, with the same alternate set.
- [OpenAI crawler overview](https://developers.openai.com/api/docs/bots): search crawling and model training are separately configurable at the host level.
- [GitHub release v0.1.3](https://github.com/zhangmask/float-lyric/releases/tag/v0.1.3) and [software license](https://github.com/zhangmask/float-lyric/blob/main/LICENSE): primary references for the Windows download and app licensing.

Optional browser regression (requires Playwright for Python and a Chromium executable):
```sh
python website/browser_smoke.py --chromium /path/to/chromium
```
This loads the generated pages on a loopback-only server under a project subpath, with JavaScript disabled, and checks both language directions, images and viewport widths at 390 px and 1080 px. No production or external services are contacted.
