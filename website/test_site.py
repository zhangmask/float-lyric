import json, sys, tempfile, unittest
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from xml.etree import ElementTree

sys.dont_write_bytecode = True
from build import build, ROUTES, RELEASE, DATA, EXAMPLES, PRODUCTION_BASE, ANALYTICS_BEACON, ANALYTICS_NOTICE


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.items = []
        self.scripts = []
        self.current = None

    def handle_starttag(self, name, attrs):
        d = dict(attrs)
        self.items.append((name, d))
        if name == "script":
            self.current = ""

    def handle_data(self, data):
        if self.current is not None:
            self.current += data

    def handle_endtag(self, name):
        if name == "script" and self.current is not None:
            self.scripts.append(self.current)
            self.current = None

    def tagged(self, name):
        return [d for tag, d in self.items if tag == name]


class SiteTest(unittest.TestCase):
    def test_site(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            base = "https://example.org/nested/float-lyric/"
            build(root,base)
            for lang,routes in ROUTES.items():
                for typ,route in enumerate(routes):
                    with self.subTest(lang=lang, route=route):
                        path = root/route/"index.html"
                        html=path.read_text(encoding="utf-8")
                        p=Page(); p.feed(html)
                        self.assertEqual(p.tagged("html")[0]["lang"],lang)
                        self.assertEqual(p.tagged("html")[0]["dir"],DATA[lang].get("dir","ltr"))
                        self.assertEqual({x["hreflang"]:urljoin(base+route,x["href"]) for x in p.tagged("a") if x.get("hreflang")},{k:base+v[typ] for k,v in ROUTES.items()})
                        self.assertEqual([x["hreflang"] for x in p.tagged("a") if x.get("aria-current")=="page"],[lang])
                        self.assertEqual(len(p.tagged("dt")),5 if not typ else 0)
                        self.assertGreaterEqual(len(html),3500)
                        self.assertEqual(len(p.tagged("h1")),1)
                        self.assertEqual(len(p.tagged("title")),1)
                        self.assertEqual(p.tagged("main")[0]["id"],"main")
                        links=p.tagged("link")
                        self.assertEqual([x['href'] for x in links if x.get("rel")=="canonical"],[base+route])
                        self.assertEqual({x["hreflang"]:x["href"] for x in links if x.get("rel")=="alternate"},{**{k:base+v[typ] for k,v in ROUTES.items()},"x-default":base+ROUTES["en"][typ]})
                        self.assertTrue(any(m.get("name")=="description" and len(m.get("content",""))>20 for m in p.tagged("meta")))
                        self.assertEqual(len(p.scripts),1)
                        self.assertEqual(p.tagged("script")[0]["type"],"application/ld+json")
                        data=json.loads(p.scripts[0])
                        app=data.get("mainEntity",data.get("about"))
                        self.assertEqual(app["softwareVersion"],"0.1.3"); self.assertEqual(app["downloadUrl"],RELEASE)
                        self.assertEqual(data["url"],base+route)
                        self.assertEqual(data["inLanguage"],lang)
                        self.assertEqual(data["name"],DATA[lang]["guideTitle" if typ else "title"])
                        self.assertEqual(data["description"],DATA[lang]["guideDesc" if typ else "description"])
                        self.assertIn("v0.1.3",html)
                        meta=p.tagged("meta")
                        self.assertEqual([m["content"] for m in meta if m.get("property")=="og:image"],[base+f"assets/player-{lang}.webp"])
                        self.assertTrue((root/f"assets/player-{lang}.webp").read_bytes().startswith(b"RIFF"))
                        self.assertEqual([m["content"] for m in meta if m.get("property")=="og:locale"],[DATA[lang]["ogLocale"]])
                        self.assertEqual({m["content"] for m in meta if m.get("property")=="og:locale:alternate"},{v["ogLocale"] for k,v in DATA.items() if k!=lang})
                        self.assertEqual([m["content"] for m in meta if m.get("name")=="description"],[data["description"]])
                        for el,field in [(a,"href") for a in p.tagged("a")]+[(i,"src") for i in p.tagged("img")]+[(x,"href") for x in links]:
                            url=urljoin(base+route,el[field])
                            if url.startswith(base):
                                file=root/urlsplit(url[len(base):]).path
                                if file.is_dir(): file/= "index.html"
                                self.assertTrue(file.is_file(),(route,el))
                        for i in p.tagged("img"):
                            self.assertIn("alt",i)
                            self.assertFalse(urlsplit(i["src"]).netloc)
            sitemap=ElementTree.parse(root/"sitemap.xml")
            self.assertEqual({x.text for x in sitemap.findall(".//{*}loc")},{base+r for rr in ROUTES.values() for r in rr})
            self.assertTrue((root/"llms.txt").is_file())

    def test_localized_content_is_full_and_unique(self):
        self.assertEqual(len(ROUTES),24)
        self.assertEqual(len({r for pair in ROUTES.values() for r in pair}),2*len(DATA))
        for k in ["title","description","lead","guideTitle","guideDesc","guideLead"]:
            self.assertEqual(len({d[k] for d in DATA.values()}),len(DATA),k)
        for lang,d in DATA.items():
            self.assertEqual((len(d["facts"]),len(d["steps"]),len(d["sections"])),(5,3,4),lang)
            self.assertGreaterEqual(sum(len(q)+len(a) for q,a in d["facts"]),300,lang)
            for field in ["lead","guideLead","cap","alt","languageLabel","nativeName"]:
                self.assertTrue(d[field].strip(),(lang,field))

    def test_niche_questions_reachable_and_genuine_locales(self):
        expected = {"km", "my", "lo", "ar", "fil", "id", "ms", "pl", "th", "vi", "hi", "tr", "fa", "zh-Hans", "zh-Hant"}
        self.assertEqual(set(EXAMPLES), expected)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            build(root, "https://example.test/p/")
            for lang in expected:
                home, guide = ROUTES[lang]
                question, answer = EXAMPLES[lang]
                intro = (root/home/"index.html").read_text()
                article = (root/guide/"index.html").read_text()
                self.assertIn('href="guide/#listening-example"', intro)
                self.assertEqual(article.count('id="listening-example"'), 1)
                for text in [question, answer]:
                    self.assertIn(text, article)
                self.assertIn(question, intro)
                self.assertNotIn('<script src=', article)
        for lang, lo, hi in [("km",0x1780,0x17ff),("lo",0xe80,0xeff),("my",0x1000,0x109f)]:
            d = DATA[lang]
            for k in ["title","description","headline","guideH1","guideLead","primary","guide","guideDesc"]:
                self.assertTrue(any(lo <= ord(ch) <= hi for ch in d[k]), (lang,k))
            for record in d["facts"]+d["steps"]+d["sections"]:
                self.assertGreater(sum(lo <= ord(ch) <= hi for ch in record[-1]), 10)
            self.assertIn("v0.1.3", d["facts"][0][1])
        # A dialect choice is not a separate UI or guaranteed model fluency.
        for token in ["الفصحى","للمصرية","لبنانية","السعودية","المغربية"]:
            self.assertIn(token, EXAMPLES["ar"][1])

    def test_production_analytics_scope(self):
        with tempfile.TemporaryDirectory() as tmp:
            prod, other = Path(tmp)/"prod", Path(tmp)/"other"
            build(prod, PRODUCTION_BASE)
            build(other, "https://zhangmask.github.io/other-project/")
            for pair in ROUTES.values():
                for route in pair:
                    path = route + "index.html"
                    html = (prod/path).read_text(encoding="utf-8")
                    self.assertEqual(html.count(ANALYTICS_BEACON), 1)
                    self.assertEqual(html.count(ANALYTICS_NOTICE), 1)
                    self.assertIn(ANALYTICS_BEACON + "</body>", html)
                    page = Page(); page.feed(html)
                    self.assertEqual(len(page.tagged("script")), 2)
                    script = page.tagged("script")[1]
                    self.assertEqual(script["src"], "https://static.cloudflareinsights.com/beacon.min.js")
                    self.assertEqual(script["type"], "module")
                    self.assertRegex(json.loads(script["data-cf-beacon"])["token"], r"^[0-9a-f]{32}$")
                    self.assertNotIn("cloudflareinsights.com", (other/path).read_text(encoding="utf-8"))
    def test_reject_bad_production_urls(self):
        for u in ["file:///tmp/", "http://example.org/", "https://user@host.example/", "https://x.test/?a=1"]:
            with self.assertRaises(ValueError):
                build(Path("."),u)


if __name__ == "__main__":
    unittest.main(verbosity=2)
