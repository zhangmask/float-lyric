import json, sys, tempfile, unittest
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from xml.etree import ElementTree

sys.dont_write_bytecode = True
from build import build, ROUTES, RELEASE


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
                        self.assertEqual(len(p.tagged("h1")),1)
                        self.assertEqual(len(p.tagged("title")),1)
                        self.assertEqual(p.tagged("main")[0]["id"],"main")
                        links=p.tagged("link")
                        self.assertEqual([x['href'] for x in links if x.get("rel")=="canonical"],[base+route])
                        self.assertEqual({x["hreflang"]:x["href"] for x in links if x.get("rel")=="alternate"},{"en":base+ROUTES["en"][typ],"zh-Hans":base+ROUTES["zh-Hans"][typ],"x-default":base+ROUTES["en"][typ]})
                        self.assertTrue(any(m.get("name")=="description" and len(m.get("content",""))>20 for m in p.tagged("meta")))
                        self.assertEqual(len(p.scripts),1)
                        self.assertEqual(p.tagged("script")[0]["type"],"application/ld+json")
                        data=json.loads(p.scripts[0])
                        app=data.get("mainEntity",data.get("about"))
                        self.assertEqual(app["softwareVersion"],"0.1.3"); self.assertEqual(app["downloadUrl"],RELEASE)
                        self.assertEqual(data["url"],base+route); self.assertIn("v0.1.3",html)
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

    def test_reject_bad_production_urls(self):
        for u in ["file:///tmp/", "http://example.org/", "https://user@host.example/", "https://x.test/?a=1"]:
            with self.assertRaises(ValueError):
                build(Path("."),u)


if __name__ == "__main__":
    unittest.main(verbosity=2)
