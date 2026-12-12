"""전 기종 안전여백·레이아웃 검수 스크린샷.

실기기(S23+ · 3버튼 내비)와 같은 조건을 브라우저에서 재현한다:
  · react-native-safe-area-context 의 웹 구현은 숨은 요소의 env(safe-area-inset-*) 를 읽는다.
    그 값을 getComputedStyle 패치로 46/34 (또는 46/48) 로 바꿔 상·하단 인셋을 흉내 낸다.
  · 상단 상태바·하단 내비게이션 바를 그림으로 덮어, 잘림 여부를 눈으로 바로 보게 한다.

사용:
    python3 scripts/shoot_safe.py            # 세 해상도 모두
    python3 scripts/shoot_safe.py 360x740    # 한 해상도만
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
OUT = os.path.join(ROOT, "shots", "safe")
PORT = 8110

if os.environ.get("VG_PW_LIBS"):
    os.environ["LD_LIBRARY_PATH"] = os.environ["VG_PW_LIBS"] + ":" + os.environ.get("LD_LIBRARY_PATH", "")

# (라벨, 가로, 세로, 상태바, 내비바, 내비 종류)
DEVICES = [
    ("360x740", 360, 740, 24, 48, "buttons"),   # 소형 안드로이드 · 3버튼
    ("390x844", 390, 844, 32, 24, "gesture"),   # 표준 · 제스처
    ("412x915", 412, 915, 46, 48, "buttons"),   # S23+ 실측값 · 3버튼
]

# 인셋 흉내 — 라이브러리의 숨은 측정 요소가 env() 대신 이 값을 읽는다.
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

# 상태바·3버튼 내비게이션 바 그림(검수용 오버레이, 앱 코드와 무관)
CHROME = """
(args) => {
  const { top, bottom, kind, w, h } = args;
  const old = document.getElementById('mock-chrome');
  if (old) old.remove();
  const box = document.createElement('div');
  box.id = 'mock-chrome';
  box.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:99999;';
  box.innerHTML = `
    <div style="position:absolute;left:0;top:0;right:0;height:${top}px;display:flex;align-items:center;
        justify-content:space-between;padding:0 14px;box-sizing:border-box;color:#fff;
        font:600 ${Math.max(9, top * 0.34)}px/1 -apple-system,'Segoe UI',sans-serif;">
      <span>2:28</span>
      <span style="letter-spacing:1px;">LTE &#9679; 44</span>
    </div>
    ${kind === 'buttons'
      ? `<div style="position:absolute;left:0;bottom:0;right:0;height:${bottom}px;display:flex;
          align-items:center;justify-content:space-around;color:#c9ced8;
          font:400 ${Math.max(10, bottom * 0.42)}px/1 -apple-system,'Segoe UI',sans-serif;">
          <span>&#9776;</span><span>&#9713;</span><span>&#10094;</span></div>`
      : `<div style="position:absolute;left:0;bottom:0;right:0;height:${bottom}px;display:flex;
          align-items:center;justify-content:center;">
          <div style="width:34%;height:4px;border-radius:2px;background:rgba(255,255,255,.55);"></div></div>`}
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
            ctx = await b.new_context(viewport={"width": w, "height": h}, device_scale_factor=2)
            page = await ctx.new_page()
            errs = []
            page.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
            await page.add_init_script("(%s)(%s)" % (PATCH, json.dumps({"top": top, "bottom": bottom})))
            await page.goto(f"http://127.0.0.1:{PORT}/", wait_until="networkidle")
            await page.wait_for_timeout(2800)

            async def shot(name):
                await page.evaluate(CHROME, {"top": top, "bottom": bottom, "kind": kind, "w": w, "h": h})
                await page.wait_for_timeout(220)
                path = os.path.join(OUT, f"{label}_{name}.png")
                await page.screenshot(path=path)
                print("  shot", path)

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
                await page.wait_for_timeout(400)

            async def to_top():
                await page.evaluate(
                    """() => { document.querySelectorAll('div').forEach((el) => {
                        const st = getComputedStyle(el);
                        if (st.overflowY === 'auto' || st.overflowY === 'scroll') el.scrollTop = 0;
                    }); window.scrollTo(0, 0); }"""
                )
                await page.wait_for_timeout(250)

            print(f"[{label}] 상태바 {top}px · 내비 {bottom}px({kind})")
            await shot("01_home")

            for name, label_ in (("탭: 지갑", "02_wallet"), ("탭: 기기", "03_device"), ("탭: 보호", "04_protect")):
                await to_top()
                await page.get_by_label(name, exact=True).click()
                await page.wait_for_timeout(900)
                await shot(label_)

            # 지갑 스크롤 아래쪽(버튼·카드 잘림 확인)
            await page.get_by_label("탭: 지갑", exact=True).click()
            await page.wait_for_timeout(600)
            await scroll(700)
            await shot("05_wallet_scrolled")
            await to_top()

            # 코인·네트워크 바텀시트
            await page.get_by_label("코인·네트워크 선택").click()
            await page.wait_for_timeout(700)
            await shot("06_network_sheet")
            await page.get_by_label("선택창 닫기").click()
            await page.wait_for_timeout(500)

            # SOS 모달
            await page.get_by_label("탭: 홈", exact=True).click()
            await page.wait_for_timeout(500)
            await to_top()
            await page.get_by_label("해킹·피싱 의심 시 긴급 대응").click()
            await page.wait_for_timeout(800)
            await shot("07_sos")
            await page.get_by_label("긴급 대응 닫기", exact=True).click()
            await page.wait_for_timeout(500)

            # Pro 모달(설정 → Pro 안내)
            await page.get_by_label("설정").click()
            await page.wait_for_timeout(600)
            await shot("08_settings")
            try:
                await page.get_by_label("Pro 기능 보기", exact=True).click()
                await page.wait_for_timeout(800)
                await shot("09_pro_modal")
            except Exception as e:  # noqa: BLE001
                print("   pro modal skip:", str(e)[:90])

            if errs:
                problems.append((label, errs[:3]))
                print("   console errors:", errs[:3])
            await ctx.close()
        await b.close()
        if problems:
            print("\n콘솔 오류:", problems)


asyncio.run(main())
