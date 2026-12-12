"""3차 검수 스크린샷 — 30개 코인 셀렉터·솔라나/비트코인 결과·긴급 대응·기기 경보."""
import asyncio
import http.server
import os
import socketserver
import threading

from playwright.async_api import async_playwright

ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "app", "dist")
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "shots", "v3")
PORT = 8102


def serve():
    os.chdir(ROOT)

    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), H)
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
        await page.wait_for_timeout(2600)

        async def shot(name):
            await page.wait_for_timeout(500)
            await page.screenshot(path=os.path.join(OUT, f"{name}.png"))
            print("shot", name)

        async def scroll(dy):
            await page.evaluate(
                """(dy) => {
                    let best = null;
                    document.querySelectorAll('div').forEach((el) => {
                        const st = getComputedStyle(el);
                        if ((st.overflowY === 'auto' || st.overflowY === 'scroll') && el.scrollHeight - el.clientHeight > 30) {
                            if (!best || el.clientHeight > best.clientHeight) best = el;
                        }
                    });
                    if (best) best.scrollTop += dy; else window.scrollBy(0, dy);
                }""",
                dy,
            )
            await page.wait_for_timeout(450)

        await shot("30_home")

        # 긴급 대응 모달
        await page.get_by_label("해킹·피싱 의심 시 긴급 대응").click()
        await page.wait_for_timeout(700)
        await shot("31_sos")
        await scroll(520)
        await shot("32_sos_steps")
        await page.get_by_label("긴급 대응 닫기", exact=True).click()
        await page.wait_for_timeout(500)

        # 지갑 — 코인 셀렉터
        await page.get_by_label("탭: 지갑").click()
        await shot("33_wallet_selector")

        await page.get_by_label("코인·네트워크 선택").click()
        await page.wait_for_timeout(700)
        await shot("34_network_sheet")

        search = page.get_by_placeholder("이름·심볼 검색 (예: 리플, BTC, 솔라나)")
        await search.fill("리플")
        await page.wait_for_timeout(500)
        await shot("35_network_search")
        await search.fill("")
        await page.wait_for_timeout(400)

        await page.get_by_label("코인 선택: 비트코인", exact=True).click()
        await page.wait_for_timeout(500)
        await page.get_by_text("예시 BTC 주소 넣기", exact=True).click()
        await shot("36_btc_ready")

        await page.get_by_label("주소·출금 안전 점검").click()
        await page.wait_for_timeout(12000)
        await shot("37_btc_result")
        await scroll(560)
        await shot("38_btc_recent")
        await scroll(-1400)

        # 솔라나 위임 스캔
        await page.get_by_label("코인·네트워크 선택").click()
        await page.wait_for_timeout(500)
        await page.get_by_label("코인 선택: 솔라나", exact=True).click()
        await page.wait_for_timeout(400)
        await page.get_by_text("예시 SOL 주소 넣기", exact=True).click()
        await page.wait_for_timeout(300)
        await page.get_by_label("Approve 승인 스캔").click()
        await page.wait_for_timeout(14000)
        await shot("39_sol_result")
        await scroll(430)
        await shot("40_sol_delegates")

        # 주소 대조 — 솔라나 유사 주소
        await scroll(-1600)
        await page.get_by_label("탭: 주소 대조").click()
        await shot("41_compare_empty")
        boxes = page.locator("input")
        await boxes.nth(0).fill("CuieVDEDtLo7FypA9SbLM9saXFdb1dsshEkyErMqkRQq")
        await boxes.nth(1).fill("CuieVDEDtLo7FypA9SbLM9saXFdb1dsshEkyErMqkRQx")
        await page.get_by_label("주소 대조하기").click()
        await page.wait_for_timeout(1200)
        await shot("42_compare_result")
        await scroll(420)
        await shot("43_compare_detail")

        # 기기 — 위험 조합 경보
        await page.get_by_label("탭: 기기").click()
        await page.wait_for_timeout(1500)
        await shot("44_device_alert")
        await scroll(700)
        await shot("45_device_remote")
        await page.get_by_text("전체 목록", exact=True).click()
        await page.wait_for_timeout(400)
        await shot("46_device_remote_all")

        print("console errors:", len(errs))
        for e in errs[:8]:
            print("  ", e[:160])
        await b.close()


asyncio.run(main())
