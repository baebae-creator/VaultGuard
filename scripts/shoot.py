"""웹 번들(dist)을 로컬에서 띄우고 화면별 스크린샷을 남긴다(디자인 검수용)."""
import asyncio
import http.server
import os
import socketserver
import threading

from playwright.async_api import async_playwright

ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "app", "dist")
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "shots")
PORT = 8095


def serve():
    os.chdir(ROOT)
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

        async def click(label=None, text=None):
            loc = page.get_by_label(label) if label else page.get_by_text(text, exact=True)
            await loc.first.click()

        await shot("01_home")
        await scroll(760)
        await shot("02_home_scroll")
        await scroll(-1200)

        # 10초 통합 진단 (지갑 미등록 상태)
        await page.get_by_label("10초 보안 진단").click()
        await page.wait_for_timeout(2800)
        await shot("03_home_scanned")
        await scroll(620)
        await shot("04_home_findings")
        await scroll(900)
        await shot("05_home_tools")
        await scroll(-1800)

        # 지갑 — 예시 지갑 스캔
        await page.get_by_label("탭: 지갑").click()
        await shot("06_wallet_empty")
        await page.get_by_text("예시 공개 지갑 주소 넣기", exact=True).click()
        await shot("06b_wallet_filled")
        await page.get_by_label("Approve 승인 스캔").click()
        await page.wait_for_timeout(9000)
        await shot("07_wallet_result")
        try:
            await page.get_by_text("이 지갑 저장", exact=True).click()
            await page.wait_for_timeout(600)
            await shot("07b_wallet_saved")
        except Exception as e:
            print("save skip", e)
        await scroll(560)
        await shot("08_wallet_list")
        try:
            await page.get_by_label("스캔 결과").click()
        except Exception:
            pass
        try:
            await page.locator("[aria-label$='승인 상세']").first.click()
            await page.wait_for_timeout(600)
            await shot("09_wallet_detail")
        except Exception as e:
            print("detail skip", e)

        # 주소 대조
        await scroll(-2600)
        await page.get_by_label("탭: 주소 대조").click()
        await shot("10_compare_empty")
        await page.get_by_placeholder("0x… 원본 지갑 주소").fill("0x3DdfA8eC3052539b6C9549F12cEA2C295cfF5296")
        await page.get_by_placeholder("0x… 붙여넣은 주소").fill("0x3DdfA8eC3052539b6C9549F12cEA2C295cfF5297")
        await page.get_by_label("주소 대조하기").click()
        await page.wait_for_timeout(5000)
        await shot("11_compare_result")
        await scroll(560)
        await shot("12_compare_scroll")

        # 감시 (Pro 게이트)
        await scroll(-2600)
        await page.get_by_label("탭: 실시간 감시").click()
        await shot("13_watch_gate")

        # 지갑까지 포함한 10초 통합 진단
        await page.get_by_label("탭: 홈").click()
        await page.get_by_label("다시 10초 진단").click()
        await page.wait_for_timeout(7500)
        await shot("13b_home_wallet")
        await scroll(720)
        await shot("13c_home_wallet_risks")
        await scroll(-1800)

        # 기기
        await page.get_by_label("탭: 기기").click()
        await page.wait_for_timeout(1800)
        await shot("14_device")
        await scroll(700)
        await shot("15_device_findings")
        await scroll(780)
        await shot("16_device_sections")
        await scroll(760)
        await shot("17_device_system")

        # 보호 - 링크
        await page.get_by_label("탭: 보호").click()
        await shot("18_protect_link")
        await page.get_by_text("스미싱 예시로 해보기", exact=True).click()
        await page.get_by_label("링크 위험 검사").click()
        await page.wait_for_timeout(7000)
        await shot("19_link_result")
        await scroll(640)
        await shot("20_link_detail")

        # 보호 - 이메일
        await scroll(-2600)
        await page.get_by_label("탭: 이메일·2FA").click()
        await page.get_by_placeholder("name@example.com").fill("qkdehdeld@gmail.com")
        await page.get_by_label("이메일·계정 점검").click()
        await page.wait_for_timeout(6000)
        await shot("21_email_result")
        await scroll(700)
        await shot("22_email_2fa")
        try:
            await page.get_by_text("거래소·은행 앱에 2단계 인증(OTP)", exact=True).click()
            await page.get_by_text("구글 계정에 2단계 인증 또는 패스키", exact=True).click()
            await page.wait_for_timeout(600)
            await shot("22b_email_checked")
        except Exception as e:
            print("check skip", e)

        # 설정
        await page.get_by_label("탭: 홈").click()
        await page.get_by_label("설정").click()
        await shot("23_settings")
        await scroll(780)
        await shot("24_settings_more")

        # Pro 모달
        await scroll(-2600)
        await page.get_by_text("Pro 기능 보기", exact=True).click()
        await page.wait_for_timeout(700)
        await shot("25_pro_modal")

        # Pro 상태로 감시 화면 확인 (localStorage 로 이 기기만 Pro 전환)
        await page.evaluate("""() => {
            const raw = localStorage.getItem('vaultguard.v1');
            const s = raw ? JSON.parse(raw) : {};
            s.pro = true;
            localStorage.setItem('vaultguard.v1', JSON.stringify(s));
        }""")
        await page.reload(wait_until="networkidle")
        await page.wait_for_timeout(2200)
        await page.get_by_label("탭: 지갑").click()
        await page.get_by_text("토큰·컨트랙트", exact=True).click()
        await page.get_by_placeholder("0x… 토큰·컨트랙트 주소").fill("0xdAC17F958D2ee523a2206206994597C13D831ec7")
        await page.get_by_label("토큰 위험 검사").click()
        await page.wait_for_timeout(7000)
        await shot("26_contract")
        await scroll(600)
        await shot("26b_contract_detail")
        await scroll(-2000)
        await page.get_by_label("탭: 실시간 감시").click()
        await page.wait_for_timeout(600)
        await shot("26c_watch_pro")
        await scroll(620)
        await shot("27_watch_pro_more")

        await page.get_by_label("탭: 홈").click()
        await page.get_by_label("설정").click()
        await page.wait_for_timeout(500)
        await shot("28_settings_pro")

        print("console errors:", len(errs))
        for e in errs[:10]:
            print(" -", e[:200])
        await b.close()


asyncio.run(main())
