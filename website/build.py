#!/usr/bin/env python3
"""Build a static public site with optional production analytics. No publishing or network calls."""
import argparse, json, posixpath, shutil
from html import escape as h
from pathlib import Path
from urllib.parse import urlsplit, urljoin
from xml.etree import ElementTree as ET

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
REPO = "https://github.com/zhangmask/float-lyric"
RELEASE = REPO + "/releases/tag/v0.1.3"
PRODUCTION_BASE = "https://zhangmask.github.io/float-lyric/"
# Public site token, not a credential. Never use it for unrelated projects.
ANALYTICS_BEACON = """<!-- Cloudflare Web Analytics --><script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "f6c4373894eb407f8785e400472a11e8"}'></script><!-- End Cloudflare Web Analytics -->"""
ANALYTICS_NOTICE = '<a href="https://developers.cloudflare.com/web-analytics/about/" lang="en" dir="ltr">Cloudflare Web Analytics</a>'
DATA = json.loads((HERE / "content.json").read_text(encoding="utf-8"))
# Site languages describe the actual text here, not available app menus or model coverage.
for locale_file in sorted((HERE / "locales").glob("*.json")):
    locale = json.loads(locale_file.read_text(encoding="utf-8"))
    code = locale["lang"]
    if code in DATA or locale_file.stem != code:
        raise ValueError(f"Duplicate or mismatched locale: {locale_file}")
    DATA[code] = locale
EXAMPLES = json.loads((HERE / "listening-examples.json").read_text(encoding="utf-8"))
if not set(EXAMPLES) <= set(DATA):
    raise ValueError("Every listening example needs a localized page")
ROUTES = {lang: (d["route"], d["route"] + "guide/") for lang, d in DATA.items()}


def build(out, base):
    u = urlsplit(base)
    if u.scheme != "https" or not u.hostname or u.username or u.password or u.query or u.fragment:
        raise ValueError("Use the final HTTPS site URL, without credentials, query or fragment.")
    base = base.rstrip("/") + "/"
    # Manual snippet is attached only to this project's production routes.
    analytics = base == PRODUCTION_BASE
    out.mkdir(parents=True, exist_ok=True)
    assets = out / "assets"
    assets.mkdir(exist_ok=True)
    for source, name in [(HERE/"style.css","style.css"),(ROOT/"docs/screenshots/player.png","player.png"),(ROOT/"src-tauri/icons/128x128.png","icon.png")]:
        shutil.copyfile(source, assets/name)
    # Each page's preview is captured from the development player with seeded original English lines.
    for locale in DATA:
        shutil.copyfile(HERE/"previews"/f"{locale}.webp", assets/f"player-{locale}.webp")
    sitemap = ET.Element("urlset", xmlns="http://www.sitemaps.org/schemas/sitemap/0.9")
    for lang,d in DATA.items():
        direction = d.get("dir", "ltr")
        preview = f"assets/player-{lang}.webp"
        for typ,route in enumerate(ROUTES[lang]):
            def rel(dst):
                path = posixpath.relpath(dst or ".", route or ".")
                return ("./" if path == "." else path.rstrip("/") + "/") if dst in sum((list(v) for v in ROUTES.values()),[]) else path
            can = urljoin(base,route)
            title,desc = (d["guideTitle"], d["guideDesc"]) if typ else (d["title"],d["description"])
            altlinks = "".join(f'<link rel="alternate" hreflang="{language}" href="{h(urljoin(base,ROUTES[l][typ]))}">' for language,l in [(k,k) for k in DATA]+[("x-default","en")])
            ogalternates = "".join(f'<meta property="og:locale:alternate" content="{h(v["ogLocale"])}">' for k,v in DATA.items() if k!=lang)
            home = rel(ROUTES[lang][0]); guide = rel(ROUTES[lang][1])
            language_links = "".join(f'<a lang="{h(k)}" dir="{v.get("dir","ltr")}" hreflang="{h(k)}" href="{rel(ROUTES[k][typ])}"{" aria-current=page" if k==lang else ""}>{h(v["nativeName"])}</a>' for k,v in DATA.items())
            language_picker = f'<details class="language-picker"><summary aria-label="{h(d["languageLabel"])}"><span aria-hidden="true">◎</span> <bdi>{h(d["nativeName"])}</bdi></summary><div class="language-grid">{language_links}</div></details>'
            ld = {"@context":"https://schema.org","@type":"WebPage" if not typ else "TechArticle","url":can,"inLanguage":lang,"name":title,"description":desc}
            app = {"@type":"SoftwareApplication","name":"FloatLyric","alternateName":"浮词","operatingSystem":"Windows 10/11 x64","applicationCategory":"MultimediaApplication","softwareVersion":"0.1.3","downloadUrl":RELEASE,"license":REPO+"/blob/main/LICENSE","sameAs":REPO}
            if not typ: ld["mainEntity"] = app
            else: ld["about"] = app
            head = f'''<!doctype html>
<html lang="{lang}" dir="{direction}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{h(title)}</title><meta name="description" content="{h(desc)}"><link rel="canonical" href="{h(can)}">{altlinks}
<meta property="og:type" content="{'article' if typ else 'website'}"><meta property="og:site_name" content="FloatLyric"><meta property="og:locale" content="{h(d['ogLocale'])}">{ogalternates}<meta property="og:title" content="{h(title)}"><meta property="og:description" content="{h(desc)}"><meta property="og:url" content="{h(can)}"><meta property="og:image" content="{h(urljoin(base,preview))}"><meta property="og:image:alt" content="{h(d['alt'])}"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" href="{rel('assets/icon.png')}"><link rel="stylesheet" href="{rel('assets/style.css')}">
<script type="application/ld+json">{json.dumps(ld,ensure_ascii=False).replace('<',chr(92)+'u003c')}</script></head>'''
            if analytics and can == base:
                head = head.replace("</head>", '<meta name="google-site-verification" content="PJyTqicz0Bh4KMT8VLCyPB913mxy1WFFVpZE97BXs-o" /></head>', 1)
            header = f'''<body><a class="skip" href="#main">{h(d['skip'])}</a><header><a href="{home}" class="brand"><img src="{rel('assets/icon.png')}" width="28" height="28" alt="">{h(d['brand'])}</a><nav aria-label="{h(d['navLabel'])}"><a href="{guide}">{h(d['guide'])}</a>{language_picker}</nav></header><main id="main">'''
            heading = h(d["guideH1" if typ else "headline"]).replace("\n","<br>")
            hero = f'''<div class="hero"><p class="kicker">{h(d['guideKicker' if typ else 'eyebrow'])}</p><h1>{heading}</h1><p class="lead">{h(d['guideLead' if typ else 'lead'])}</p>'''
            if typ:
                body = hero + "</div>" + "".join(f'<section class="chapter"><span aria-hidden="true">{h(n)}</span><div><h2>{h(t)}</h2><p>{h(p)}</p></div></section>' for n,t,p in d["sections"])
                if lang in EXAMPLES:
                    question, answer = EXAMPLES[lang]
                    body += f'<section class="chapter listening-example" id="listening-example"><span aria-hidden="true">05</span><div><h2>{h(question)}</h2><p>{h(answer)}</p></div></section>'
                body += f'<p class="refs"><a href="{home}">{h(d["back"])}</a><a href="{REPO}/issues">{h(d["help"])}</a></p>'
            else:
                body = hero + f'''<div class="actions"><a class="primary" href="{RELEASE}">{h(d['primary'])}</a><a href="{guide}">{h(d['secondary'])}</a></div><p class="note">{h(d['installnote'])}</p></div>
<figure><img src="{rel(preview)}" alt="{h(d['alt'])}" width="1080" height="720"><figcaption>{h(d['cap'])} {h(d['alt'])}</figcaption></figure>
<section><h2>{h(d['stepsTitle'])}</h2><ol class="steps">''' + "".join(f"<li><h3>{h(t)}</h3><p>{h(p)}</p></li>" for t,p in d["steps"]) + f'</ol><a href="{guide}">{h(d["readGuide"])}</a></section>'
                if lang in EXAMPLES:
                    question, _ = EXAMPLES[lang]
                    body += f'<p class="example-link"><a href="{guide}#listening-example">{h(question)}</a></p>'
                body += f'<section><h2>{h(d["factsTitle"])}</h2><dl>' + "".join(f'<dt>{h(q)}</dt><dd>{h(ans)}</dd>' for q,ans in d["facts"]) + '</dl></section>'
            footer = f'''</main><footer><span>FloatLyric · <a href="{REPO}/blob/main/LICENSE">{h(d['license'])}</a></span><a href="{REPO}">{h(d['source'])}</a><a href="{RELEASE}">{h(d['proof'])}</a></footer></body></html>'''
            if analytics:
                footer = footer.replace("</footer></body>", ANALYTICS_NOTICE + "</footer>" + ANALYTICS_BEACON + "</body>")
            dest = out/route/"index.html"
            dest.parent.mkdir(parents=True,exist_ok=True)
            dest.write_text(head+header+body+footer+"\n",encoding="utf-8")
            ET.SubElement(ET.SubElement(sitemap,"url"),"loc").text=can
    ET.ElementTree(sitemap).write(out/"sitemap.xml",encoding="utf-8",xml_declaration=True)
    # This optional reader aid is generated with the chosen production base;
    # the repository copy remains valid even before a site is deployed.
    summary = (ROOT/"llms.txt").read_text(encoding="utf-8")
    summary += "\n## Localized listening guides\n\n"
    for lang,d in DATA.items():
        summary += f"- [{d['nativeName']}: {d['home'] if 'home' in d else d['brand']}]({urljoin(base,ROUTES[lang][0])}) · [{d['guide']}]({urljoin(base,ROUTES[lang][1])})\n"
    (out/"llms.txt").write_text(summary,encoding="utf-8")
    (out/".nojekyll").touch()

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url",required=True,help="Your final public HTTPS origin and project subpath")
    parser.add_argument("--out",type=Path,default=HERE/"dist")
    args=parser.parse_args()
    build(args.out,args.base_url)
