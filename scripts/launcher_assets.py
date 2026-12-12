#!/usr/bin/env python3
"""VaultGuard 런처 아이콘 — 순수 타이포그래피 'VG.' (Oxanium ExtraBold).

앱 안쪽 헤더(자물쇠 프리즘 + VAULTGUARD)는 그대로 두고, 바탕화면에 보이는
런처 아이콘만 글씨 아이콘으로 바꾼다. 옆에 놓이는 구루픽('G.')과 같은 규칙:
  · #0B0D12 다크 판 위에 굵은 흰 글씨
  · 오른쪽 아래 에메랄드 점(#10B981)

사용:
    python3 scripts/launcher_assets.py

큰 글씨로 렌더 → 잉크(불투명 픽셀) 경계로 잘라 → 목표 폭에 맞춰 축소 → 가운데 배치.
그래서 글꼴의 좌우 여백(side bearing)에 상관없이 아이콘마다 크기가 똑같이 맞는다.
"""
import asyncio
import base64
import io
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "app", "assets")
FONT = os.path.join(ASSETS, "fonts", "Oxanium-ExtraBold.ttf")
BG = "#0B0D12"
GREEN = "#10B981"
WHITE = "#FFFFFF"
RENDER = 4096

if os.environ.get("VG_PW_LIBS"):
    os.environ["LD_LIBRARY_PATH"] = os.environ["VG_PW_LIBS"] + ":" + os.environ.get("LD_LIBRARY_PATH", "")

from playwright.async_api import async_playwright  # noqa: E402
from PIL import Image  # noqa: E402


def font_face() -> str:
    with open(FONT, "rb") as f:
        b64 = base64.b64encode(f.read()).decode()
    return f"@font-face{{font-family:VGX;src:url(data:font/ttf;base64,{b64}) format('truetype');font-weight:800;}}"


def wordmark_html(color: str, dot: str) -> str:
    return f"""<html><head><meta charset="utf-8"><style>
      {font_face()}
      html,body{{margin:0;padding:0;background:transparent;}}
      #t{{position:absolute;left:120px;top:120px;font-family:VGX;font-weight:800;
          font-size:1100px;line-height:1;letter-spacing:-0.02em;color:{color};white-space:pre;}}
      /* 마침표는 글꼴의 네모 점이 아니라 동그라미 — 구루픽 아이콘과 같은 규칙 */
      #d{{display:inline-block;width:0.2em;height:0.2em;border-radius:50%;background:{dot};
          margin-left:0.07em;vertical-align:baseline;}}
    </style></head><body><div id="t">VG<span id="d"></span></div></body></html>"""


async def render_wordmark(page, color: str, dot: str) -> Image.Image:
    await page.set_content(wordmark_html(color, dot))
    await page.wait_for_timeout(250)
    raw = await page.screenshot(omit_background=True, clip={"x": 0, "y": 0, "width": RENDER, "height": RENDER})
    img = Image.open(io.BytesIO(raw)).convert("RGBA")
    bbox = img.split()[3].point(lambda a: 255 if a > 8 else 0).getbbox()
    if not bbox:
        raise RuntimeError("글씨를 렌더하지 못했습니다")
    return img.crop(bbox)


def compose(mark: Image.Image, size: int, width_ratio: float, bg: str | None, out: str) -> None:
    """잉크 폭을 width_ratio×size 에 맞춰 축소해 가운데 놓는다."""
    target_w = max(1, int(round(size * width_ratio)))
    scale = target_w / mark.width
    w = target_w
    h = max(1, int(round(mark.height * scale)))
    small = mark.resize((w, h), Image.LANCZOS)

    canvas = Image.new("RGBA", (size, size), bg if bg else (0, 0, 0, 0))
    # 세로는 글씨 잉크(대문자 높이 + 아래 점)의 중앙을 판 중앙에 둔다.
    canvas.alpha_composite(small, ((size - w) // 2, (size - h) // 2))
    canvas.save(os.path.join(ASSETS, out))
    print(f"{out:34s} {size}x{size}  ink={w}x{h}  bg={bg or 'transparent'}")


VARIANTS = [
    # 파일, 캔버스, 잉크 폭 비율, 배경
    # 적응형 전경은 '안전 원(지름 = 판의 66%)' 안에 들어오게 0.60 으로 둔다.
    ("icon.png", 1024, 0.62, BG),
    ("android-icon-foreground.png", 1024, 0.60, None),
    ("splash-icon.png", 1024, 0.78, None),
    ("favicon.png", 96, 0.66, BG),
]


async def build():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={"width": RENDER, "height": RENDER}, device_scale_factor=1)

        colored = await render_wordmark(page, WHITE, GREEN)
        mono = await render_wordmark(page, WHITE, WHITE)

        for out, size, ratio, bg in VARIANTS:
            compose(colored, size, ratio, bg, out)
        compose(mono, 1024, 0.60, None, "android-icon-monochrome.png")

        # 적응형 아이콘 배경은 단색 판(전경과 같은 톤).
        Image.new("RGBA", (1024, 1024), BG).save(os.path.join(ASSETS, "android-icon-background.png"))
        print(f"{'android-icon-background.png':34s} 1024x1024  solid {BG}")

        # 눈으로 확인할 미리보기 — 런처 타일(스퀴클) 안에 넣은 모습.
        await browser.close()


if __name__ == "__main__":
    asyncio.run(build())
