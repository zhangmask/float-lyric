"""Optional local browser QA: python website/browser_smoke.py --chromium PATH [--evidence DIR]."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from playwright.sync_api import sync_playwright
import sys
sys.dont_write_bytecode = True
from build import build,ROUTES,DATA,EXAMPLES
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass

def run(browser_path, evidence):
    with TemporaryDirectory() as tmp:
        out = Path(tmp)/"project"
        build(out,"https://example.test/project/")
        srv=ThreadingHTTPServer(("127.0.0.1",0),partial(Quiet,directory=tmp))
        Thread(target=srv.serve_forever,daemon=True).start()
        base=f"http://127.0.0.1:{srv.server_port}/project"
        try:
            with sync_playwright() as p:
                browser=p.chromium.launch(executable_path=browser_path,headless=True,args=["--disable-dev-shm-usage"])
                for width,height in [(390,844),(1080,720)]:
                    page=browser.new_page(viewport={"width":width,"height":height},java_script_enabled=False)
                    external=[]
                    def local_only(route):
                        if route.request.url.startswith(base+"/"):
                            return route.continue_()
                        external.append(route.request.url)
                        return route.abort()
                    page.route("**/*",local_only)
                    for lang,routes in ROUTES.items():
                        for typ,route in enumerate(routes):
                            response=page.goto(base+"/"+route)
                            assert response.ok and page.locator("h1").is_visible(),(lang,typ)
                            assert page.locator("html").get_attribute("lang")==lang,(lang,typ)
                            assert page.locator("html").get_attribute("dir")==DATA[lang].get("dir","ltr"),lang
                            assert page.evaluate("document.documentElement.scrollWidth")<=width,(lang,width,typ)
                            assert page.evaluate("[...document.images].every(i=>i.complete&&i.naturalWidth>0)"),lang
                            if evidence and lang in ("fa","tr","hi","ar","de","zh-Hant","ja","id","vi","th","ms","fil","km","lo","my") and typ==0:
                                evidence.mkdir(parents=True,exist_ok=True)
                                page.screenshot(path=evidence/f"{lang}-{width}.png")
                            if evidence and lang=="th" and typ==1:
                                evidence.mkdir(parents=True,exist_ok=True)
                                page.screenshot(path=evidence/f"th-guide-{width}.png",full_page=True)
                            if lang in EXAMPLES and typ == 0:
                                # Use the link a visitor uses, not a direct /guide/ request.
                                page.locator(".example-link a").click()
                                example=page.locator("#listening-example")
                                assert page.url.endswith("/guide/#listening-example") and example.is_visible()
                                assert example.locator("h2").inner_text()==EXAMPLES[lang][0]
                                assert example.locator("p").inner_text()==EXAMPLES[lang][1]
                                if evidence and lang in ("km","lo","my","ar"):
                                    page.screenshot(path=evidence/f"{lang}-example-{width}.png")
                                page.go_back()
                            page.locator(".language-picker summary").click()
                            grid=page.locator(".language-grid")
                            assert grid.is_visible() and grid.locator("a").count()==len(DATA),lang
                            bounds=grid.bounding_box()
                            assert bounds and bounds['x']>=0 and bounds['x']+bounds['width']<=width+1,(lang,width,bounds)
                            if evidence and lang in ("fa","ar","th") and typ==0:
                                page.screenshot(path=evidence/f"{lang}-selector-{width}.png")
                            switch="th" if lang not in ("ar","th") else ("fil" if lang=="th" else "en")
                            grid.locator(f'a[hreflang="{switch}"]').click()
                            assert page.locator("html").get_attribute("lang")==switch,lang
                            assert page.url==base+"/"+ROUTES[switch][typ],(lang,typ)
                    assert not external, external
                    page.close()
                    print(f"{width}px · {len(DATA)*2} pages, images, widths, RTL and language switches passed (JavaScript disabled).")
                browser.close()
        finally:
            srv.shutdown(); srv.server_close()

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__); p.add_argument("--chromium",required=True); p.add_argument("--evidence",type=Path)
    a=p.parse_args(); run(a.chromium,a.evidence)
