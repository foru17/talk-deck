"""Run against a disposable local demo room. This test clears its moderation queue.
LIVE_ADMIN_SECRET must match .dev.vars. Run with uv run --with playwright python scripts/live-e2e.py
"""
import os
import shutil
import subprocess
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ORIGIN = os.getenv('LIVE_ORIGIN') or f"http://127.0.0.1:{int(os.getenv('LIVE_PORT', '4320'))}"
DEMO = ORIGIN + "/d/demo/"
SHOTS = Path(os.getenv("LIVE_SHOTS", ".wrangler/live-shots"))
CHROME = Path.home() / ("Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/"
                        "Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing")
NICK = "<img src=x onerror=alert(1)>"
TEXT = "第一条测试留言"


def button(root, name):
    return root.get_by_role("button", name=name, exact=True)


def shot(page, name):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), name
    page.screenshot(path=SHOTS / f"{name}.png", animations="disabled")


def main(browser, key):
    issues, scripts, connections = [], [], []

    def watch(context):
        page = context.new_page()
        page.on("dialog", lambda d: (issues.append("dialog " + d.type), d.dismiss()))
        page.on("pageerror", lambda e: issues.append(str(e)))
        page.on("console", lambda m: issues.append(m.text) if m.type == "error" else None)
        page.on("websocket", lambda ws: connections.append(ws.url))
        page.set_default_timeout(7000)
        return page

    def desktop():
        return browser.new_context(viewport={"width": 1440, "height": 900}, color_scheme="light")

    screen = watch(desktop())
    audience = watch(browser.new_context(viewport={"width": 390, "height": 844},
                                         color_scheme="light", is_mobile=True, has_touch=True))
    admin = watch(desktop())
    admin.on("request", lambda req: scripts.append(req.url) if req.resource_type == "script" else None)
    def live_urls():
        return [url for url in connections if "/api/live/" in url]

    screen.goto(DEMO)
    expect(screen.locator("#live-open")).to_be_visible()
    assert not live_urls()
    audience.goto(DEMO + "live")
    admin.goto(DEMO + "admin#k=" + key)
    expect(admin.locator("#board")).to_be_visible()
    assert admin.url == DEMO + "admin"
    assert all("slides.js" not in url for url in scripts)
    assert not admin.evaluate("localStorage.length + sessionStorage.length")
    expect(admin.locator("#viewers")).to_have_text("1 人在线")
    switch = admin.get_by_role("switch")
    expect(switch).to_have_text("开启留言")
    switch.click()
    expect(audience.locator("#status")).to_have_text("留言已开启")
    vid = audience.evaluate("localStorage.getItem('deck-live:demo:vid')")
    assert vid
    print("PASS  auth · hash cleared · no slides.js · open")

    assert len(live_urls()) == 2  # only admin and audience
    screen.keyboard.press("l")
    expect(screen.locator("#live-url")).to_have_text(DEMO + "live")
    qr = screen.locator("#live-qr svg")
    expect(qr).to_be_visible()
    if shutil.which("zbarimg"):
        path = SHOTS / "qr.png"
        qr.screenshot(path=path)
        decoded = subprocess.check_output(["zbarimg", "-q", "--raw", path], text=True).strip()
        assert decoded == DEMO + "live"
        print("PASS  QR decoded", decoded)
    else:
        assert qr.evaluate("""async (svg, url) => {
          const code = (await import('/engine/vendor/qrcode.mjs')).default(0, 'M');
          code.addData(url); code.make();
          const div = document.createElement('div');
          div.innerHTML = code.createSvgTag({cellSize:6, margin:24, scalable:true});
          return div.firstChild.isEqualNode(svg);
        }""", DEMO + "live")
    screen.keyboard.press("Escape")
    screen.locator("#live-open").click()
    expect(qr).to_be_visible()
    button(screen, "关闭").click()
    expect(screen.locator(".live-rail")).to_have_count(1)
    for _ in range(50):
        if len(live_urls()) >= 3: break
        screen.wait_for_timeout(100)
    assert len(live_urls()) == 3, live_urls()
    print("PASS  no automatic screen socket · L + button share one connection")
    screen.locator(".brand").click()
    expect(screen.locator(".layout-cover")).to_be_visible()

    audience.locator("#nick").fill(NICK)
    message = audience.locator("#message")
    message.fill(TEXT)
    expect(audience.locator("#left")).to_have_text(f"剩余 {200 - len(TEXT)} 字")
    button(audience, "发送").click()
    pending = admin.locator("#pending")
    approved = admin.locator("#approved")
    feed = audience.locator("#feed")
    expect(pending).to_contain_text(TEXT)
    expect(pending.locator("b")).to_have_text(NICK[:20])
    expect(audience.locator("#mine")).to_have_text("待审")
    expect(feed).not_to_contain_text(TEXT)
    assert audience.evaluate("localStorage.getItem('deck-live:demo:vid')") == vid
    button(pending, "通过").click()
    expect(feed).to_contain_text(TEXT)
    expect(audience.locator("#mine")).to_have_text("已通过")
    expect(feed.locator("img")).to_have_count(0)
    print("PASS  pending private · nickname literal · approved public · mine")

    button(approved, "上屏").click()
    toast = screen.locator("#live-toast")
    expect(toast).to_contain_text(TEXT)
    expect(toast.locator("b")).to_have_text(NICK[:20])
    shot(screen, "toast")
    presenter = watch(screen.context)
    presenter.goto(DEMO + "presenter")
    connect = button(presenter, "连接直播留言")
    expect(connect).to_be_visible()
    expect(presenter.frame_locator("#cur-frame").locator("#stage .slide-body")).to_be_visible()
    assert len(live_urls()) == 4
    connect.click()
    expect(connect).to_be_hidden()
    expect(presenter.locator("#current-live")).to_contain_text(TEXT)
    expect(presenter.locator("#recent-live")).to_contain_text(TEXT)
    expect(presenter.locator("#presenter-live a")).to_have_attribute("href", "/d/demo/admin")
    expect(presenter.locator("#presenter-live button")).to_have_count(0)
    assert len(live_urls()) == 5  # includes audience rename
    print("PASS  toast · presenter read-only · no preview sockets")

    clicked = watch(desktop())
    clicked.goto(DEMO)
    clicked.locator("#live-open").click()
    expect(clicked.locator("#live-toast")).to_contain_text(TEXT)
    clicked.close()

    explicit = watch(desktop())
    explicit.goto(DEMO + "?live=1")
    expect(explicit.locator("#live-toast")).to_contain_text(TEXT)
    explicit.goto(DEMO + "?preview=1&live=1")
    expect(explicit.locator("#stage .slide-body")).to_be_visible()
    expect(explicit.locator("#live-open")).to_be_hidden()
    explicit.keyboard.press("l")
    expect(explicit.locator(".live-rail")).to_have_count(0)
    explicit.goto(DEMO)
    expect(explicit.locator("#live-toast")).to_contain_text(TEXT)
    assert len(live_urls()) == 8
    explicit.close()
    print("PASS  live=1 · preview overrides live and session · slug preference restored")

    # Override just this browser's config response, keeping the actual room and deck intact.
    def sidebar(route):
        response = route.fetch()
        config = response.json()
        config["live"]["onscreen"] = "sidebar"
        route.fulfill(response=response, json=config)

    screen.route("**/demo/deck.json", sidebar)
    screen.reload()
    rail = screen.locator("#live-sidebar")
    expect(rail).to_contain_text(TEXT)
    stage = screen.locator("#stage").bounding_box()
    assert stage["x"] + stage["width"] <= rail.bounding_box()["x"]
    shot(screen, "sidebar")
    screen.unroute("**/demo/deck.json", sidebar)
    screen.reload()
    expect(toast).to_contain_text(TEXT)
    button(approved, "置顶").click()
    expect(screen.locator("#live-pin")).to_contain_text(TEXT)
    print("PASS  sidebar outside slide · toast restored · pinned")

    # One other viewer's question leaves an actionable pending card in the captures.
    audience.evaluate("""() => {
      const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/live/demo/ws');
      ws.onopen = () => ws.send(JSON.stringify({t:'hello',role:'audience',nick:'小满'}));
      ws.onmessage = e => {
        if (JSON.parse(e.data).t === 'welcome')
          ws.send(JSON.stringify({t:'say',text:'从会议记录生成清单后，怎么确认没有漏掉行动项？'}));
      };
    }""")
    expect(pending).to_contain_text("小满")
    expect(audience.locator("#viewers")).to_have_text("2 人在线")
    for scheme in ("light", "dark"):
        for page, name in ((audience, "audience"), (admin, "admin")):
            page.emulate_media(color_scheme=scheme)
            shot(page, name + "-" + scheme)
    admin.set_viewport_size({"width": 390, "height": 844})
    shot(admin, "admin-mobile")
    admin.set_viewport_size({"width": 1440, "height": 900})
    button(approved, "撤下").click()
    expect(toast).to_have_count(0)
    expect(approved).to_contain_text(TEXT)
    expect(screen.locator("#live-pin")).to_contain_text(TEXT)
    expect(presenter.locator("#current-live")).not_to_contain_text(TEXT)
    button(admin, "清屏").click()
    button(admin, "确认").click()
    expect(admin.locator("#board article")).to_have_count(0)
    expect(screen.locator("#live-pin")).to_have_count(0)
    switch.click()
    expect(audience.locator("#status")).to_have_text("留言已关闭")
    message.fill("已关闭时再次发言")
    button(audience, "发送").click()
    expect(audience.locator("#feedback")).to_have_text("留言已关闭")
    print("PASS  hide retains approved and pin · clear · close · closed rejection")

    # Drop a server connection after the first state. Reconnect to the real room.
    routes = []

    def intercept(ws):
        routes.append(ws)
        ws.connect_to_server()

    audience.route_web_socket("**/api/live/demo/ws", intercept)
    audience.reload()
    expect(audience.locator("#nick")).to_have_value(NICK[:20])
    expect(audience.locator("#status")).to_have_text("留言已关闭")
    routes[0].close(code=1011, reason="disconnect")
    expect(audience.locator("#status")).to_have_text("正在重连…")
    expect(audience.locator("#status")).to_have_text("留言已关闭")
    assert len(routes) == 2 and audience.evaluate("localStorage.getItem('deck-live:demo:vid')") == vid
    print("PASS  nickname restored · reconnect with stable vid")
    assert not issues, issues
    print("PASS  0 dialogs · 0 console errors · 0 page errors")


if __name__ == "__main__":
    SHOTS.mkdir(parents=True, exist_ok=True)
    token = subprocess.check_output(["node", "scripts/live-key.mjs", "demo"], text=True).splitlines()[0]
    with sync_playwright() as playwright:
        chrome = playwright.chromium.launch(executable_path=CHROME if CHROME.exists() else None)
        try:
            main(chrome, token)
        finally:
            chrome.close()
    print("LIVE E2E OK")
