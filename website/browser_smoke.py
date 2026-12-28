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
from build import build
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
                    for route in ["/","/guide/","/zh/","/zh/guide/"]:
                        response=page.goto(base+route)
                        assert response.ok and page.locator("h1").is_visible()
                        assert page.evaluate("document.documentElement.scrollWidth")<=width
                        assert page.evaluate("[...document.images].every(i=>i.complete&&i.naturalWidth>0)")
                        previous=page.locator("html").get_attribute("lang")
                        page.locator("nav a[hreflang]").click()
                        assert page.locator("html").get_attribute("lang") != previous
                    if evidence:
                        evidence.mkdir(parents=True,exist_ok=True)
                        page.goto(base+"/zh/"); page.screenshot(path=evidence/f"zh-{width}.png")
                    page.close()
                    print(f"{width}px · 4 routes, images, width, and 4 language switches passed (JavaScript disabled).")
                browser.close()
        finally:
            srv.shutdown(); srv.server_close()

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__); p.add_argument("--chromium",required=True); p.add_argument("--evidence",type=Path)
    a=p.parse_args(); run(a.chromium,a.evidence)
