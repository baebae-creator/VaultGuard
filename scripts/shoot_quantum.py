"""
양자보안 정책(무료/Pro 구분 · 이 기기 전용 백업 경고) 화면 검수 스크린샷.

· app/dist 웹 빌드를 띄워 실제 화면을 그대로 찍는다.
· 412x915(S23+)에서 영어·한국어, 무료·Pro 네 조합을 확인한다.
· 무료: 양자 탭 상단 무료/Pro 카드 → 백업 경고 + Pro 게이트 → 게이트에서 페이월
· Pro : 양자 탭 상단 무료/Pro 카드 → 백업 경고 + 백업 카드(만들기/복구)

사용:  python3 scripts/shoot_quantum.py
"""
import asyncio
import http.server
import json
import os
import socketserver
import threading

from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, "app", "dist")
OUT = os.path.join(ROOT, "shots", "quantum")
PORT = 8131

if os.environ.get("VG_PW_LIBS"):
    os.environ["LD_LIBRARY_PATH"] = os.environ["VG_PW_LIBS"] + ":" + os.environ.get("LD_LIBRARY_PATH", "")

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

SEED = """
(args) => {
  const { lang, pro } = args;
  const today = new Date().toISOString().slice(0, 10);
  const state = {
    pro: pro,
    lang: lang,
    onboarded: true,
    trialStartedAt: null,
    plan: pro ? 'yearly' : null,
    wallets: [],
    selected: null,
    device: null,
    lastWallet: null,
    lastQuantum: null,
    history: [],
    quota: { date: today, wallet: 0, link: 0, email: 0, quantum: 0 },
    email: '',
    twofa: {},
    alerts: { accessibility: true, approval: true, phishing: true },
    watch: { enabled: false, intervalMin: 60 },
  };
  window.localStorage.setItem('vaultguard.v1', JSON.stringify(state));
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


CASES = [
    ("en_free", "en", False),
    ("en_pro", "en", True),
    ("ko_free", "ko", False),
    ("ko_pro", "ko", True),
]

WALLET_LABEL = {"en": "Tab: Wallet", "ko": "탭: 지갑"}
QUANTUM_LABEL = {"en": "Quantum", "ko": "양자"}


async def main():
    os.makedirs(OUT, exist_ok=True)
    serve()
    async with async_playwright() as p:
        b = await p.chromium.launch()
        problems = []
        for name, lang, pro in CASES:
            ctx = await b.new_context(viewport={"width": 412, "height": 915}, device_scale_factor=2, locale="en-US")
            page = await ctx.new_page()
            errs = []
            page.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
            await page.add_init_script("(%s)(%s)" % (PATCH, json.dumps({"top": 46, "bottom": 48})))
            await page.add_init_script("(%s)(%s)" % (SEED, json.dumps({"lang": lang, "pro": pro})))
            await page.goto(f"http://127.0.0.1:{PORT}/", wait_until="networkidle")
            await page.wait_for_timeout(2400)

            async def shot(tag):
                await page.wait_for_timeout(350)
                path = os.path.join(OUT, f"{name}_{tag}.png")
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
                await page.wait_for_timeout(420)

            print(f"[{name}]")
            await page.get_by_label(WALLET_LABEL[lang], exact=True).click()
            await page.wait_for_timeout(700)
            await page.get_by_text(QUANTUM_LABEL[lang], exact=True).first.click()
            await page.wait_for_timeout(700)
            await shot("01_quantum_top")
            await scroll(560)
            await shot("02_quantum_freepro")
            await scroll(700)
            await shot("03_backup_warning")
            await scroll(700)
            await shot("04_backup_gate" if not pro else "04_backup_create")
            if not pro:
                label = "Unlock backup with Pro" if lang == "en" else "Pro로 백업 열기"
                try:
                    await page.get_by_text(label, exact=True).first.click()
                    await page.wait_for_timeout(900)
                    await shot("05_paywall_pqc")
                except Exception as e:  # noqa: BLE001
                    print("   paywall skip:", str(e)[:120])

            if errs:
                problems.append((name, errs[:3]))
                print("   console errors:", errs[:3])
            await ctx.close()
        await b.close()
        print("PROBLEMS:" if problems else "no console errors", problems if problems else "")


asyncio.run(main())
