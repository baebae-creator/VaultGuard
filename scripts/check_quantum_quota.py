"""무료 양자 점검 1회/일 게이트가 실제로 동작하는지 웹 빌드로 확인한다."""
import asyncio, http.server, json, os, socketserver, threading
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, "app", "dist")
OUT = os.path.join(ROOT, "shots", "quantum")
PORT = 8137
if os.environ.get("VG_PW_LIBS"):
    os.environ["LD_LIBRARY_PATH"] = os.environ["VG_PW_LIBS"] + ":" + os.environ.get("LD_LIBRARY_PATH", "")

CFG = {
    "pro": False, "lang": "ko", "onboarded": True, "trialStartedAt": None, "plan": None,
    "wallets": [], "selected": None, "device": None, "lastWallet": None, "lastQuantum": None,
    "history": [], "quota": {"date": "", "wallet": 0, "link": 0, "email": 0, "quantum": 0},
    "email": "", "twofa": {}, "alerts": {"accessibility": True, "approval": True, "phishing": True},
    "watch": {"enabled": False, "intervalMin": 60},
}

def serve():
    os.chdir(DIST)
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()

async def main():
    serve()
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 412, "height": 915}, device_scale_factor=2)
        page = await ctx.new_page()
        page.on("console", lambda m: print("console:", m.type, m.text[:200]) if m.type == "error" else None)
        await page.add_init_script(
            "((s) => { window.localStorage.setItem('vaultguard.v1', JSON.stringify(s)); })(%s)" % json.dumps(CFG)
        )
        await page.goto(f"http://127.0.0.1:{PORT}/", wait_until="networkidle")
        await page.wait_for_timeout(2200)
        await page.get_by_label("탭: 지갑", exact=True).click(); await page.wait_for_timeout(600)
        await page.get_by_text("양자", exact=True).first.click(); await page.wait_for_timeout(600)
        await page.get_by_text("예시 주소 넣기", exact=True).click(); await page.wait_for_timeout(500)
        await page.get_by_text("양자 노출 점검", exact=True).first.click()
        await page.wait_for_timeout(9000)
        print("after first scan quota:", await page.evaluate("() => { const s = JSON.parse(localStorage.getItem('vaultguard.v1')||'{}'); return s.quota; }"))
        await page.screenshot(path=os.path.join(OUT, "quota_01_after_first.png"))
        await page.get_by_text("양자 노출 점검", exact=True).first.click()
        await page.wait_for_timeout(1200)
        await page.screenshot(path=os.path.join(OUT, "quota_02_second_blocked.png"))
        body = await page.evaluate("() => document.body.innerText")
        print("paywall shown:", "스캔 한도" in body, "| pro quantum copy:", "양자 점검 1회" in body)
        await ctx.close(); await b.close()

asyncio.run(main())
