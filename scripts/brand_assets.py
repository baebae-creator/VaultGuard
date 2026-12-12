#!/usr/bin/env python3
"""VaultGuard 브랜드 심볼(app/assets/brand/vaultguard-mark.svg)로 앱 아이콘·스플래시·파비콘을 만든다.

사용:
    python3 scripts/brand_assets.py

4096px로 렌더한 뒤 LANCZOS로 줄여 계단 현상을 없앤다.
브라우저(Playwright chromium)가 필요한데, 시스템 라이브러리가 없는 환경에서는
VG_PW_LIBS 환경변수에 필요한 .so 디렉터리를 지정하면 된다.
"""
import asyncio
import io
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "app", "assets")
MARK = os.path.join(ASSETS, "brand", "vaultguard-mark.svg")
BG = "#0B0D12"
GREEN = "#10B981"
RENDER = 4096

if os.environ.get("VG_PW_LIBS"):
    os.environ["LD_LIBRARY_PATH"] = os.environ["VG_PW_LIBS"] + ":" + os.environ.get("LD_LIBRARY_PATH", "")

from playwright.async_api import async_playwright  # noqa: E402
from PIL import Image  # noqa: E402

# 심볼 원본 비율
VB_W, VB_H = 290.0, 400.0


def svg_markup(mono=False):
    svg = open(MARK).read()
    if mono:
        for c in ("#10B981", "#FFFFFF"):
            svg = svg.replace(c, "#FFFFFF")
    return svg


def page_html(mono, bg, height_ratio):
    body = svg_markup(mono)
    h = RENDER * height_ratio
    w = h * VB_W / VB_H
    return f"""<body style="margin:0;width:{RENDER}px;height:{RENDER}px;
        background:{bg or 'transparent'};display:flex;align-items:center;justify-content:center;">
      <div style="width:{w}px;height:{h}px">{body.replace('<svg ', '<svg style="width:100%;height:100%" ')}</div>
    </body>"""


VARIANTS = [
    # 이름, 파일, 캔버스, 심볼 높이 비율, 배경, 단색 여부
    ("icon", "icon.png", 1024, 0.66, BG, False),
    ("adaptive-foreground", "android-icon-foreground.png", 1024, 0.56, None, False),
    ("monochrome", "android-icon-monochrome.png", 1024, 0.56, None, True),
    ("splash", "splash-icon.png", 1024, 0.84, None, False),
    ("favicon", "favicon.png", 96, 0.74, BG, False),
]


async def build():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        for name, out, size, ratio, bg, mono in VARIANTS:
            page = await browser.new_page(
                viewport={"width": RENDER, "height": RENDER}, device_scale_factor=1
            )
            await page.set_content(page_html(mono, bg, ratio))
            await page.wait_for_timeout(150)
            raw = await page.screenshot(omit_background=bg is None)
            await page.close()
            img = Image.open(io.BytesIO(raw)).convert("RGBA")
            img = img.resize((size, size), Image.LANCZOS)
            path = os.path.join(ASSETS, out)
            img.save(path)
            print(f"{out:32s} {size}x{size}  bg={bg}  mono={mono}")
        # 안드로이드 적응형 아이콘 배경은 단색 판
        bgimg = Image.new("RGBA", (1024, 1024), BG)
        bgimg.save(os.path.join(ASSETS, "android-icon-background.png"))
        print("android-icon-background.png    1024x1024  solid", BG)
        await browser.close()


if __name__ == "__main__":
    asyncio.run(build())
