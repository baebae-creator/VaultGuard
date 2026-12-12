"""브랜드(심볼·워드마크·서체) 적용 후 화면 검수용 스크린샷.

    python3 scripts/shoot_brand.py

webserve: dist/ 를 8096 포트에 임시로 띄우고 390x844(2배)로 찍는다.
"""
import asyncio
import http.server
import os
import socketserver
import threading

from playwright.async_api import async_playwright  # noqa: E402

if os.environ.get("VG_PW_LIBS"):
    os.environ["LD_LIBRARY_PATH"] = os.environ["VG_PW_LIBS"] + ":" + os.environ.get("LD_LIBRARY_PATH", "")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, "app", "dist")
OUT = os.path.join(ROOT, "shots")
PORT = 8096


def serve():
    os.chdir(DIST)
    handler = http.server.SimpleHTTPRequestHandler
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


async def main():
    os.makedirs(OUT, exist_ok=True)
    serve()
    async with async_playwright() as p:
        b = await p.chromium.launch()
        page = await b.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=2)
        errs = []
        page.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        await page.goto(f"http://127.0.0.1:{PORT}/", wait_until="networkidle")
        await page.evaluate("document.fonts.ready")
        await page.wait_for_timeout(2600)

        async def shot(name):
            await page.wait_for_timeout(400)
            await page.screenshot(path=os.path.join(OUT, f"{name}.png"))
            print("shot", name)

        await shot("01_home_v2")

        # 헤더만 확대해서 확인
        await page.screenshot(path=os.path.join(OUT, "01a_header_v2.png"), clip={"x": 0, "y": 0, "width": 390, "height": 90})

        await page.get_by_label("설정", exact=True).click()
        await shot("01b_settings_v2")

        await page.get_by_label("뒤로", exact=True).click()
        await page.wait_for_timeout(500)

        # 10초 진단 → 점수 숫자(Oxanium) 확인
        await page.get_by_label("10초 보안 진단").click()
        await page.wait_for_timeout(3000)
        await shot("01d_home_score_v2")

        await page.get_by_label("탭: 지갑", exact=True).click()
        await shot("01c_wallet_v2")

        if errs:
            print("console errors:", errs[:5])
        await b.close()


if __name__ == "__main__":
    asyncio.run(main())
