"""브랜드 적용 전 화면 회귀 확인용 — 기기·보호·지갑 결과 화면 몇 장."""
import asyncio
import http.server
import os
import socketserver
import threading

from playwright.async_api import async_playwright

if os.environ.get("VG_PW_LIBS"):
    os.environ["LD_LIBRARY_PATH"] = os.environ["VG_PW_LIBS"] + ":" + os.environ.get("LD_LIBRARY_PATH", "")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, "app", "dist")
OUT = os.path.join(ROOT, "shots")
PORT = 8097


def serve():
    os.chdir(DIST)
    handler = http.server.SimpleHTTPRequestHandler
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()


async def main():
    serve()
    async with async_playwright() as p:
        b = await p.chromium.launch()
        page = await b.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=2)
        await page.goto(f"http://127.0.0.1:{PORT}/", wait_until="networkidle")
        await page.evaluate("document.fonts.ready")
        await page.wait_for_timeout(2400)

        async def shot(name):
            await page.wait_for_timeout(400)
            await page.screenshot(path=os.path.join(OUT, f"{name}.png"))
            print("shot", name)

        await page.get_by_label("탭: 기기", exact=True).click()
        await shot("01e_device_v2")
        await page.get_by_label("탭: 보호", exact=True).click()
        await shot("01f_protect_v2")
        await page.get_by_label("탭: 지갑", exact=True).click()
        await page.get_by_text("예시 공개 지갑 주소 넣기", exact=True).click()
        await page.get_by_label("Approve 승인 스캔").click()
        await page.wait_for_timeout(8000)
        await shot("01g_wallet_result_v2")
        await b.close()


if __name__ == "__main__":
    asyncio.run(main())
