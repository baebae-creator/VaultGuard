"""레이아웃 실측 — 인셋을 흉내 낸 상태에서 상단/하단 여백과 가로 넘침을 숫자로 확인한다."""
import asyncio
import http.server
import json
import os
import socketserver
import threading

from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, "app", "dist")
PORT = 8111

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
    return new Proxy(cs, { get(t, k) {
      if (k === 'paddingTop') return top + 'px';
      if (k === 'paddingBottom') return bottom + 'px';
      if (k === 'paddingLeft' || k === 'paddingRight') return '0px';
      const v = t[k]; return typeof v === 'function' ? v.bind(t) : v;
    }});
  };
}
"""

PROBE = """
() => {
  const out = { vw: window.innerWidth, vh: window.innerHeight, scrollers: [], texts: [] };
  const all = document.querySelectorAll('div,span');
  let scrollTopMost = null;
  for (const el of all) {
    const st = getComputedStyle(el);
    if (st.overflowY === 'auto' || st.overflowY === 'scroll') {
      const r = el.getBoundingClientRect();
      out.scrollers.push({ top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height), scrollTop: Math.round(el.scrollTop), sh: el.scrollHeight });
    }
  }
  // 화면에 보이는 글자 중 가장 위/가장 아래
  let minTop = 9999, maxBottom = -1, minTopText = '', maxBottomText = '', overflowX = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const t = walk.currentNode.textContent.trim();
    if (!t) continue;
    const p = walk.currentNode.parentElement;
    const r = p.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (r.top < minTop) { minTop = r.top; minTopText = t.slice(0, 20); }
    if (r.bottom > maxBottom) { maxBottom = r.bottom; maxBottomText = t.slice(0, 20); }
    if (r.right > window.innerWidth + 1 || r.left < -1) {
      overflowX.push({ t: t.slice(0, 18), l: Math.round(r.left), rr: Math.round(r.right) });
    }
  }
  out.minTop = Math.round(minTop); out.minTopText = minTopText;
  out.maxBottom = Math.round(maxBottom); out.maxBottomText = maxBottomText;
  out.overflowX = overflowX.slice(0, 6);
  out.docScrollW = document.documentElement.scrollWidth;
  return out;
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


DEVICES = [
    ("360x740", 360, 740, 24, 48),
    ("390x844", 390, 844, 32, 24),
    ("412x915", 412, 915, 46, 48),
]

TABS = [("탭: 홈", "home"), ("탭: 지갑", "wallet"), ("탭: 기기", "device"), ("탭: 보호", "protect")]


async def main():
    serve()
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for label, w, h, top, bottom in DEVICES:
            ctx = await b.new_context(viewport={"width": w, "height": h})
            page = await ctx.new_page()
            await page.add_init_script("(%s)(%s)" % (PATCH, json.dumps({"top": top, "bottom": bottom})))
            await page.goto(f"http://127.0.0.1:{PORT}/", wait_until="networkidle")
            await page.wait_for_timeout(2600)
            print(f"\n=== {label}  상태바 {top} · 내비 {bottom} ===")
            for sel, name in TABS:
                await page.get_by_label(sel, exact=True).click()
                await page.wait_for_timeout(800)
                r = await page.evaluate(PROBE)
                flag_top = "OK " if r["minTop"] >= top else "!! "
                flag_bot = "OK " if r["maxBottom"] <= h - bottom + 1 else "!! "
                print(
                    f" {name:8s} top={r['minTop']:4d}({r['minTopText'][:12]}) {flag_top}"
                    f" bottom={r['maxBottom']:4d}({r['maxBottomText'][:10]}) {flag_bot}"
                    f" scrollW={r['docScrollW']} overflowX={len(r['overflowX'])}"
                )
                if r["overflowX"]:
                    print("    overflow:", r["overflowX"])
                for s in r["scrollers"]:
                    print(f"    scroller top={s['top']} bottom={s['bottom']} h={s['h']} scrollTop={s['scrollTop']} content={s['sh']}")
            await ctx.close()
        await b.close()


asyncio.run(main())
