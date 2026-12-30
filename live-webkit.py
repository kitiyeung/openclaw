import base64, io, json, sys, time, urllib.request
from PIL import Image, ImageChops

port, label = sys.argv[1], sys.argv[2]
W = "http://127.0.0.1:4444"
def call(method, path, body=None):
    req = urllib.request.Request(W + path, method=method, data=None if body is None else json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req, timeout=60))["value"]
caps = {"capabilities": {"alwaysMatch": {"webkitgtk:browserOptions": {"binary": "/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser", "args": ["--automation"]}}}}
s = call("POST", "/session", caps)
sid = s["sessionId"]; base = f"/session/{sid}"
js = lambda src, *a: call("POST", base + "/execute/sync", {"script": src, "args": list(a)})
def find(src, *a):
    for _ in range(60):
        v = js(src, *a)
        if v: return v
        time.sleep(0.5)
    raise SystemExit("not found: " + src + str(a))
def click(el):
    call("POST", base + f"/element/{list(el.values())[0]}/click", {})
def q(sel): return find("return document.querySelector(arguments[0])", sel)
def by_text(sel, text): return find("return [...document.querySelectorAll(arguments[0])].find(e => e.textContent.trim() === arguments[1] && e.getClientRects().length) || null", sel, text)
def move(x, y):
    call("POST", base + "/actions", {"actions": [{"type": "pointer", "id": "m", "parameters": {"pointerType": "mouse"}, "actions": [{"type": "pointerMove", "duration": 50, "origin": "viewport", "x": x, "y": y}]}]})
def shot(): return Image.open(io.BytesIO(base64.b64decode(call("GET", base + "/screenshot")))).convert("RGB")
try:
    call("POST", base + "/window/rect", {"width": 1280, "height": 900})
    call("POST", base + "/url", {"url": f"http://127.0.0.1:{port}/activity#token=throwaway-proof"})
    time.sleep(9)
    js("""Object.defineProperty(Navigator.prototype, 'maxTouchPoints', {configurable: true, get: () => 1});
      window.__errors = []; addEventListener('mousemove', e => window.__last = [e.clientX, e.clientY], true);
      addEventListener('error', e => __errors.push(String(e.message)));
      addEventListener('unhandledrejection', e => __errors.push(String(e.reason)));
      const orig = console.error; console.error = (...a) => { __errors.push(a.map(String).join(' ')); orig(...a); };""")
    print("browser:", s["capabilities"].get("browserName"), "WebKitGTK", s["capabilities"].get("browserVersion"))
    print("agent:", js("return navigator.userAgent"))
    print("fullscreenEnabled:", js("return document.fullscreenEnabled"), " maxTouchPoints:", js("return navigator.maxTouchPoints"))
    js("window.dispatchEvent(new CustomEvent('openclaw:command-palette-open'))")
    click(by_text("[role=option]", "Desktop"))
    time.sleep(3)
    def connect():
        click(by_text("openclaw-desktop-panel button", "Connect"))
        q("openclaw-desktop-panel .desktop-surface canvas")
        time.sleep(2)
        click(q("openclaw-desktop-panel .desktop-stage__take-control"))
        time.sleep(3)
    def measure(name):
        time.sleep(0.8)
        r = js("const r = document.querySelector('openclaw-desktop-panel .desktop-surface canvas').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]")
        x, y = round(r[0] + r[2] / 2), round(r[1] + r[3] / 2)
        # WebDriver coordinates settle a moment after the window changes size.
        last = None
        for _ in range(10):
            move(x + 120, y + 120); time.sleep(0.6); move(x, y); time.sleep(0.6)
            px, py = js("return window.__last")
            if (px, py) == last: break
            last = (px, py)
        box = (px - 40, py - 40, px + 40, py + 40)
        move(x + 120, y + 120); time.sleep(0.7); away = shot().crop(box)
        move(x, y); time.sleep(0.7); full = shot(); here = full.crop(box)
        assert js("return window.__last") == [px, py]
        n = sum(1 for p in ImageChops.difference(away, here).getdata() if sum(p) > 30)
        full.save(f"wk-{label}-{name}.png"); here.save(f"wk-{label}-{name}-patch.png")
        canvases = js("return [...document.querySelectorAll('body > canvas')].map(c => ({left: c.style.left, top: c.style.top, visibility: c.style.visibility || 'visible', popoverOpen: c.matches(':popover-open')}))")
        print(f"{label} view={name} fullscreen={js('return !!document.fullscreenElement')} mouseSeenByPage={px},{py} pointerPixels={n} canvases={json.dumps(canvases)}")
    def fullscreen(on):
        click(q("openclaw-desktop-panel .desktop-fullscreen-button"))
        find("return (!!document.fullscreenElement) === arguments[0]", on)
    connect()
    measure("normal")
    fullscreen(True); measure("fullscreen")
    fullscreen(False); measure("after-fullscreen")
    fullscreen(True)
    click(by_text("openclaw-desktop-panel button", "Disconnect"))
    time.sleep(2)
    count = js("return document.querySelectorAll('body > canvas').length")
    print(f"{label} disconnected in full screen: fullscreen={js('return !!document.fullscreenElement')} pointerCanvases={count}")
    connect()
    measure("reconnected-fullscreen")
    errors = js("return window.__errors")
    print(f"{label} page errors and console.error: {len(errors)}")
    for e in errors: print("  ", e[:200])
finally:
    call("DELETE", base)
