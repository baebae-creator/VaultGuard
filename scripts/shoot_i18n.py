"""
볼트가드 이중 언어(영/한) 검수 스크린샷.

· app/dist 웹 빌드를 띄워 실제 화면을 그대로 찍는다(웹 미리보기 — 기기 탭은 예시 값).
· 412x915(S23+ 실측)와 360x800 두 해상도에서, 영어·한국어 화면을 각각 확인한다.
· 첫 실행 온보딩 → 설정 언어 토글 → 4개 탭 · 설정 · 페이월 순으로 찍는다.

사용:  python3 scripts/shoot_i18n.py
"""
import asyncio
import http.server
import json
import os
import socketserver
import sys
import threading

from playwright.async_api import async_playwright

ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DIST = os.path.join(ROOT, "app", "dist")
OUT = os.path.join(ROOT, "shots", "i18n")
PORT = 8123

if os.environ.get("VG_PW_LIBS"):
    os.environ["LD_LIBRARY_PATH"] = os.environ["VG_PW_LIBS"] + ":" + os.environ.get("LD_LIBRARY_PATH", "")

DEVICES = [
    ("412x915", 412, 915, 46, 48, "buttons"),
    ("360x800", 360, 800, 24, 48, "buttons"),
]

PATCH = """
(args) => {
  const { top, bottom } = args;
  const orig = window.getComputedStyle.bind(window);
  const isProbe = (el) => el && el.style && el.style.position === 'fixed' && el.style.zIndex === '-1';
  window.getComputedStyle = function (el, ps) {
    const cs = orig(el, ps);
    if (!isProbe(el)) return cs;
    return new Proxy(cs, {
      get(t, k) {
        if (k === 'paddingTop') return top + 'px';
        if (k === 'paddingBottom') return bottom + 'px';
        if (k === 'paddingLeft' || k === 'paddingRight') return '0px';
        const v = t[k];
        return typeof v === 'function' ? v.bind(t) : v;
      },
    });
  };
}
"""

CHROME = """
(args) => {
  const { top, bottom } = args;
  const old = document.getElementById('mock-chrome');
  if (old) old.remove();
  const box = document.createElement('div');
  box.id = 'mock-chrome';
  box.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:99999;';
  box.innerHTML = `
    <div style="position:absolute;left:0;top:0;right:0;height:${top}px;display:flex;align-items:center;
        justify-content:space-between;padding:0 14px;box-sizing:border-box;color:#fff;
        font:600 ${Math.max(9, top * 0.34)}px/1 -apple-system,'Segoe UI',sans-serif;">
      <span>2:28</span><span style="letter-spacing:1px;">LTE &#9679; 44</span>
    </div>
    <div style="position:absolute;left:0;bottom:0;right:0;height:${bottom}px;display:flex;
        align-items:center;justify-content:space-around;color:#c9ced8;
        font:400 ${Math.max(10, bottom * 0.42)}px/1 -apple-system,'Segoe UI',sans-serif;">
        <span>&#9776;</span><span>&#9713;</span><span>&#10094;</span></div>
  `;
  document.body.appendChild(box);
}
"""


def serve():
    os.chdir(DIST)

    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


async def main():
    os.makedirs(OUT, exist_ok=True)
    want = sys.argv[1] if len(sys.argv) > 1 else None
    serve()
    async with async_playwright() as p:
        b = await p.chromium.launch()
        problems = []
        for label, w, h, top, bottom, kind in DEVICES:
            if want and want != label:
                continue
            ctx = await b.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, locale="en-US")
            page = await ctx.new_page()
            errs = []
            page.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
            await page.add_init_script("(%s)(%s)" % (PATCH, json.dumps({"top": top, "bottom": bottom})))
            await page.goto(f"http://127.0.0.1:{PORT}/", wait_until="networkidle")
            await page.wait_for_timeout(2600)

            async def shot(name):
                await page.evaluate(CHROME, {"top": top, "bottom": bottom, "kind": kind})
                await page.wait_for_timeout(200)
                path = os.path.join(OUT, f"{label}_{name}.png")
                await page.screenshot(path=path)
                print("  shot", path)

            async def to_top():
                await page.evaluate(
                    """() => { document.querySelectorAll('div').forEach((el) => {
                        const st = getComputedStyle(el);
                        if (st.overflowY === 'auto' || st.overflowY === 'scroll') el.scrollTop = 0;
                    }); window.scrollTo(0, 0); }"""
                )
                await page.wait_for_timeout(250)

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
                await page.wait_for_timeout(380)

            print(f"[{label}]")

            # 1) 첫 실행 온보딩 (영어 기본)
            await shot("01_onboarding_en")

            # 2) 온보딩에서 한국어로 1탭 전환
            await page.get_by_label("한국어", exact=True).click()
            await page.wait_for_timeout(500)
            await shot("02_onboarding_ko")

            # 3) 온보딩 남은 장을 넘겨 한국어 화면 검수
            await page.get_by_label("다음", exact=True).click()
            await page.wait_for_timeout(420)
            await page.get_by_label("다음", exact=True).click()
            await page.wait_for_timeout(420)
            await shot("02b_onboarding_ko_last")
            await page.get_by_label("시작하기", exact=True).click()
            await page.wait_for_timeout(1200)
            await shot("03_home_ko")
            await scroll(560)
            await shot("04_home_ko_scroll")
            await to_top()
            for name, tag in (("탭: 지갑", "05_wallet_ko"), ("탭: 기기", "06_device_ko"), ("탭: 보호", "07_protect_ko")):
                await to_top()
                await page.get_by_label(name, exact=True).click()
                await page.wait_for_timeout(800)
                await shot(tag)
            await page.get_by_label("탭: 홈", exact=True).click()
            await page.wait_for_timeout(600)
            await to_top()
            await page.get_by_label("설정", exact=True).click()
            await page.wait_for_timeout(700)
            await shot("08_settings_ko")

            # 4) 설정에서 영어로 전환 → 영어 화면 검수
            await page.get_by_label("English", exact=True).click()
            await page.wait_for_timeout(700)
            await shot("09_settings_en")
            await page.get_by_label("Back", exact=True).click()
            await page.wait_for_timeout(700)
            await shot("10_home_en")
            await scroll(560)
            await shot("11_home_en_scroll")
            await to_top()
            for name, tag in (("Tab: Wallet", "12_wallet_en"), ("Tab: Device", "13_device_en"), ("Tab: Protect", "14_protect_en")):
                await to_top()
                await page.get_by_label(name, exact=True).click()
                await page.wait_for_timeout(800)
                await shot(tag)

            # 5) 페이월(영어) — 설정 → Pro
            await page.get_by_label("Tab: Home", exact=True).click()
            await page.wait_for_timeout(600)
            await page.get_by_label("Settings", exact=True).click()
            await page.wait_for_timeout(600)
            try:
                await page.get_by_label("See what Pro includes", exact=True).click()
                await page.wait_for_timeout(900)
                await shot("15_paywall_en")
                await page.get_by_label("Close", exact=True).first.click()
                await page.wait_for_timeout(500)
            except Exception as e:  # noqa: BLE001
                print("   paywall skip:", str(e)[:100])

            # 6) 한국어 페이월
            await page.get_by_label("한국어", exact=True).click()
            await page.wait_for_timeout(600)
            try:
                await page.get_by_label("Pro 기능 보기", exact=True).click()
                await page.wait_for_timeout(900)
                await shot("16_paywall_ko")
                await page.get_by_label("닫기", exact=True).first.click()
                await page.wait_for_timeout(400)
            except Exception as e:  # noqa: BLE001
                print("   paywall ko skip:", str(e)[:100])

            # 7) SOS(한국어 연락처)
            await page.get_by_label("뒤로", exact=True).click()
            await page.wait_for_timeout(600)
            await page.get_by_label("해킹·피싱 의심 시 긴급 대응").click()
            await page.wait_for_timeout(800)
            await shot("17_sos_ko")
            await page.get_by_label("긴급 대응 닫기", exact=True).first.click()
            await page.wait_for_timeout(400)

            # 8) SOS(영어 연락처) — 설정에서 영어로 바꾼 뒤 확인
            await page.get_by_label("설정", exact=True).click()
            await page.wait_for_timeout(600)
            await page.get_by_label("English", exact=True).click()
            await page.wait_for_timeout(600)
            await page.get_by_label("Back", exact=True).click()
            await page.wait_for_timeout(600)
            await page.get_by_label("Suspected hack or scam? Emergency steps").click()
            await page.wait_for_timeout(800)
            await shot("18_sos_en")
            await page.get_by_label("Close emergency steps", exact=True).first.click()
            await page.wait_for_timeout(300)

            # 9) 지갑 스캔 화면(주소 입력 + 스캔 버튼 활성) — 읽기 전용 배지 확인
            await page.get_by_label("Tab: Wallet", exact=True).click()
            await page.wait_for_timeout(600)
            await page.get_by_label("Use a sample ETH address").click()
            await page.wait_for_timeout(500)
            await shot("19_wallet_en_sample")
            await scroll(1200)
            await shot("20_wallet_en_result")

            if errs:
                problems.append((label, errs[:3]))
                print("   console errors:", errs[:3])
            await ctx.close()
        await b.close()
        if problems:
            print("PROBLEMS:", problems)
        else:
            print("no console errors")


asyncio.run(main())
