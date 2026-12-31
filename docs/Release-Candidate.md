# Release candidate · 发布前验收

The public installer remains v0.1.3. This candidate combines the revised local player, per-track service consent, focused settings, dedicated floating-window preferences, synchronized lyric motion, refined toolbar, and 18-language interface with dedicated language lists, 33 lyric target choices and a separate 18-locale (36-page) discoverability site. It is not a signed installer, a deployment or a tested native Windows release. Mobile installers, bundled translation models, automatic music downloads and sponsored credit services are not included.

## Verified on the candidate

- TypeScript/Vite production build with the existing locked dependency set.
- 56 Node tests for timeline preservation, playback, export, target identifiers, language sorting and multilingual local search; 47 isolated native Rust tests (13 discovery/storage/language and 34 provider/data/contract), including all 33 targets against loopback fixture responses. 509 source UI messages have exact coverage and matching interpolation placeholders across 17 translated dictionaries.
- Production front-end browser fixture: focus layout 1080×720 / 720×500 / 390×700, folio regression, language changes, local-first consent, subtitle timing, short-cue playback, keyboard interactions, service settings and no external browser requests. The Tauri bridge in these tests is synthetic, not a native Windows backend or proof of cloud-service accuracy.
- Standalone public-site tests: all 36 multilingual static routes, metadata and sitemap, images, no horizontal overflow and language switches at 390 px / 1080 px with JS disabled.

- Native Windows AudioShake adapter, independently installed local text endpoint and official DeepSeek Flash hosted translation passed limited real synthetic-fixture tests ([API verification](API-Verification.md)); other hosted text routes were not verified successfully. Cloud services may charge. This does not constitute full packaged Windows application acceptance.

## Native Windows and publication gates

1. Review the candidate UI and public page design. For a native smoke test in an isolated checkout, use the Windows MSVC Rust toolchain, required C++ tools, WebView2 and the project lockfile (`npm ci`, `npm run tauri dev`). Test local audio you have permission to use, import/auto-discover LRC and SRT, edit/export, overlay position, restart persistence, and explicit cancel/consent behavior. Use synthetic local inputs/mock endpoints, not paid services for acceptance.
2. After an explicit release approval, choose the new version and update app package/lock metadata, Tauri configuration and release notes. Build on Windows (`npm run tauri build`), inspect the resulting installer and verify clean install, upgrade and uninstall on a disposable Windows account or VM. Decide code-signing and communicate installer trust status honestly. The version in this development checkout is unchanged; do not distribute a rebuilt binary as the already-published v0.1.3.
3. Before making the new release and website public, verify the actual assets and install links. Update the public README, site content, structured-data version, screenshot caption and llms.txt only to features actually being shipped. Review license and model/service claims.
4. Build the separate website with the final HTTPS address (`python website/build.py --base-url <verified-url>`). Preview locally and accept the design, then publish just its generated static directory to a configured Pages target, not the working tree. Verify all paths, canonical links, sitemap and origin crawling settings before linking the homepage to the repository and requesting indexing. See [website build notes](../website/README.md).
5. The current language work comprises 18 UI locales, 33 lyric targets (plus custom names), and 24 website locales. Future platform/service work stays outside this candidate. Review all interface and site languages before release; actual dialect and model quality must not be inferred from offline protocol tests.

Publishing this source does not publish a new installer or deploy the website. No Pages, app-store, payment or partner settings are changed by the source updates.
