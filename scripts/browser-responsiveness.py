"""Desktop and real-touch WanderSite checks. Public mode only issues GET requests."""
import os
import json
import re
import mimetypes
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright

fixture=Path(os.environ.get("CATALOG_FIXTURES","/tmp/wander-perf-fixtures"))
root=Path(__file__).resolve().parents[1]
live=os.getenv("WANDER_PUBLIC_URL")
base=live.rstrip("/") if live else "http://wander.test"
proxy=os.getenv("BROWSER_PROXY") if live else None
output=Path(os.environ.get("SCREENSHOT_DIR","/tmp/wander-responsiveness"))
output.mkdir(exist_ok=True,parents=True)
ROW={"id":"507f1f77bcf86cd799439011","title":"Hotel Fixture","location":"Paris","country":"France","category":"Boutique","isCurated":True,"coordinates":[2.35,48.85],"imageUrl":"/missing-fake-photo.jpg"}

def setup(page, *, fail_map=False, recent=False, bad_picture=False):
    errors,requests=[],[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("request",lambda r:requests.append(r.url))
    if live:
        return errors,requests
    leaf_attempt=0
    def route(r):
        nonlocal leaf_attempt
        u=urlparse(r.request.url)
        if u.netloc=="wander.test":
            if u.path in ["/listings","/"]:
                file="filtered.html" if u.query else "index.html"
                r.fulfill(path=str(fixture/file),content_type="text/html; charset=UTF-8");return
            if u.path=="/listings/map-data":
                r.fulfill(json={"status":"ok","listings":[ROW]});return
            if u.path=="/listings/recent-data":
                r.fulfill(json={"status":"ok","listings":[ROW]});return
            if u.path=="/socket.io/socket.io.js":
                r.fulfill(content_type="application/javascript",body="""window.socketEvidence={connect:0,disconnect:0};
                window.io=()=>({connected:false, on(_,cb){this.start=cb;}, emit(){}, connect(){this.connected=true;socketEvidence.connect++;this.start?.();}, disconnect(){if(this.connected)socketEvidence.disconnect++;this.connected=false;}});""");return
            file=root/"public"/u.path.lstrip("/")
            if file.is_file():
                if bad_picture and u.path.endswith("fallback.svg") and "fixture-image" in u.query:
                    r.abort();return
                r.fulfill(path=str(file),content_type=mimetypes.guess_type(file)[0]);return
            r.fulfill(status=404,body="Missing fixture resource");return
        name=Path(u.path).name
        if name=="leaflet.js":
            leaf_attempt+=1
            if fail_map and leaf_attempt==1:r.abort();return
            r.fulfill(path=str(fixture/"leaflet.js"),content_type="application/javascript");return
        if name=="leaflet.css":
            r.fulfill(path=str(fixture/"leaflet.css"),content_type="text/css");return
        if "bootstrap" in name:
            script=name.endswith(".js");r.fulfill(path=str(fixture/("bootstrap.js" if script else "bootstrap.css")),content_type="application/javascript" if script else "text/css");return
        if name.endswith(".png"):
            r.fulfill(path=str(root/"public/images/stay-image-fallback.svg"),content_type="image/svg+xml");return
        r.fulfill(status=200,body="")
    page.route("**/*",route)
    script="AbortSignal.any=undefined;AbortSignal.timeout=undefined;Object.defineProperty(document,'visibilityState',{get:()=>window.fixtureHidden?'hidden':'visible'});"
    if recent:script+="localStorage.setItem('wandersite.recent.v1',"+json.dumps(json.dumps([ROW["id"]]))+");"
    page.add_init_script(script)
    return errors,requests

with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_BIN"),proxy={"server":proxy} if proxy else None)
    desktop=b.new_page(viewport={"width":1440,"height":900},ignore_https_errors=bool(proxy),reduced_motion="reduce")
    errors,request_log=setup(desktop,fail_map=True)
    desktop.goto(base+"/listings",wait_until="domcontentloaded")
    expect(desktop.get_by_role("heading",name="Find a stay. Find your somewhere.")).to_be_visible()
    expect(desktop.locator("#catalog-search").get_by_role("button",name="Explore stays")).to_be_visible()
    desktop.screenshot(path=output/"wandersite-1440.png")
    assert not any("/leaflet.js" in u or "/listings/map-data" in u for u in request_log),request_log
    if not live:
        expect(desktop.get_by_role("link",name="Skip to content")).to_have_attribute("href","#wander-main")
        desktop.keyboard.press("Tab")
        expect(desktop.get_by_role("link",name="Skip to content")).to_be_focused()
        desktop.keyboard.press("Enter")
        expect(desktop.locator("#wander-main")).to_be_focused()
        desktop.evaluate("window.fixtureHidden=true;document.dispatchEvent(new Event('visibilitychange'))")
        assert desktop.evaluate("socketEvidence.disconnect") == 1
        desktop.evaluate("window.fixtureHidden=false;document.dispatchEvent(new Event('visibilitychange'))")
        assert desktop.evaluate("socketEvidence.connect") == 2
        desktop.locator("#listings-map").scroll_into_view_if_needed()
        expect(desktop.get_by_role("button",name="Retry map")).to_be_visible(timeout=14000)
        expect(desktop.locator("#map-count")).to_have_text("Map unavailable")
        desktop.get_by_role("button",name="Retry map").click()
        expect(desktop.locator("#map-count")).to_have_text("1 mapped location",timeout=15000)
        expect(desktop.locator("#map-list").get_by_text("Hotel Fixture")).to_be_visible()
        hist=b.new_page()
        hist_errors,_=setup(hist,recent=True)
        hist.goto(base+"/listings")
        block=hist.locator("#recently-viewed")
        expect(block).to_be_visible()
        expect(block.locator("img")).to_have_attribute("src","/images/stay-image-fallback.svg")
        block.get_by_role("button",name="Clear history").click()
        expect(block).to_be_hidden()
        expect(hist.locator("#catalog-search input[type=search]")).to_be_focused()
        assert hist.evaluate("localStorage.getItem('wandersite.recent.v1')")== "[]"
        assert not hist_errors,hist_errors
    if live:
        hrefs=desktop.locator(".hotel-card-linkwrap").evaluate_all("links=>links.map(l=>new URL(l.href).pathname)")
        ids=list(dict.fromkeys(x.rsplit("/",1)[-1] for x in hrefs if re.fullmatch(r"/listings/[a-f0-9]{24}",x)))[:2]
        assert len(ids)==2
        desktop.goto(base+"/listings/compare?ids="+",".join(ids),wait_until="domcontentloaded")
        expect(desktop.get_by_role("heading",name="Compare your stays")).to_be_visible()
        expect(desktop.locator(".compare-property-heading")).to_have_count(2)
        assert "/javascript/map.js" not in desktop.content()
    for width,height in [(320,568),(390,844)]:
        phone=b.new_page(viewport={"width":width,"height":height},is_mobile=True,has_touch=True,ignore_https_errors=bool(proxy))
        err,log=setup(phone)
        phone.goto(base+"/listings",wait_until="domcontentloaded")
        expect(phone.locator("#catalog-search button")).to_be_visible()
        assert phone.evaluate("document.documentElement.scrollWidth === innerWidth")
        phone.screenshot(path=output/f"wandersite-{width}.png")
        menu=phone.get_by_role("button",name="Toggle navigation")
        assert menu.bounding_box()["height"]>=44
        menu.tap()
        expect(menu).to_have_attribute("aria-expanded","true")
        expect(phone.get_by_role("link",name="Discover hotels")).to_be_visible()
        expect(phone.locator("#navbarNavAltMarkup")).to_have_class(re.compile(r"\bshow\b"))
        menu.tap()
        expect(menu).to_have_attribute("aria-expanded","false")
        phone.locator("#catalog-search input[type=search]").fill("Paris")
        phone.locator("#catalog-search button").tap()
        expect(phone.get_by_role("heading",name="Matching stays")).to_be_visible(timeout=25000)
        assert urlparse(phone.url).path=="/listings"
        assert phone.evaluate("document.documentElement.scrollWidth === innerWidth")
        assert phone.locator("#sort").bounding_box()["height"]>=44
        assert not any("/leaflet.js" in u or "/listings/map-data" in u for u in log),log
        assert not err,err
    assert not errors,errors
    print("Browser checks passed: deferred Leaflet, 1440 landing, 320/390 touch and filter without map requests" +
          (" (public read-only)." if live else ", same-process failure/retry map, recent image recovery/clear, skip, and background socket lifecycle (synthetic)."))
