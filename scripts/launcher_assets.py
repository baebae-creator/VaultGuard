#!/usr/bin/env python3
"""VaultGuard 런처 아이콘 — ApexQuant(AQ.)와 같은 규칙의 'VG.'

사용자 요청(2026-12-12): "글자 크기는 AQ 크기로 통일" — 즉 ApexQuant 아이콘과
같은 글꼴(Oxanium ExtraBold), 같은 크기(적응형 전경 300px · icon.png 430px),
같은 초록 점(#22C55E), 같은 어두운 바탕(#0B0E14)으로 VG. 를 다시 그린다.

ApexQuant 자산에서 실측한 값(1024 판 기준):
  · 전경(300px): 대문자 높이 207, 글자 잉크 279~670, 초록 점 지름 45, 점 중심 y 608
  · icon.png(430px): 대문자 높이 297, 글자 잉크 180~741, 초록 점 지름 65, 점 중심 y 649
  · 점 지름 = 0.15em, 점 간격 = 0.157em, 점 중심 = 기준선 + 0.107em
Oxanium ExtraBold 는 300px 에서 대문자 높이가 정확히 207 로 같아, 같은 px 크기를 쓰면
ApexQuant 와 글자 높이가 픽셀 단위로 일치한다.

사용:
    python3 scripts/launcher_assets.py
"""
import os

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "app", "assets")
FONT = os.path.join(ASSETS, "fonts", "Oxanium-ExtraBold.ttf")

BG = (11, 14, 20, 255)  # #0B0E14 — ApexQuant 아이콘과 같은 바탕
WHITE = (245, 247, 250, 255)  # #F5F7FA
GREEN = (34, 197, 94, 255)  # #22C55E
RADIUS = 225  # icon.png 모서리(1024 기준, ApexQuant 실측값)

TEXT = "VG"


def mark_layer(size: int, text_px: int, color=WHITE, dot=GREEN, cap_center: int | None = None) -> Image.Image:
    """투명 판 위에 'VG' + 오른쪽 초록 점을 그린다(잉크 기준 배치)."""
    font = ImageFont.truetype(FONT, text_px)
    bbox = font.getbbox(TEXT)  # (left, top, right, bottom) — 원점은 텍스트 기준점
    ink_w = bbox[2] - bbox[0]
    cap_h = bbox[3] - bbox[1]

    dot_d = round(text_px * 0.15)
    gap = round(text_px * 0.157)
    dot_dy = round(text_px * 0.107)
    if cap_center is None:
        cap_center = size // 2

    group_w = ink_w + gap + dot_d
    # ApexQuant 와 같은 광학 중심(판 폭의 50.8%)에 둔다 — 글자·점 묶음이 살짝 오른쪽.
    left = size * 0.5078 - group_w / 2
    x0 = left - bbox[0]
    y0 = cap_center - (bbox[1] + bbox[3]) / 2

    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.text((x0, y0), TEXT, font=font, fill=color)

    dot_cx = left + ink_w + gap + dot_d / 2
    dot_cy = y0 + bbox[3] + dot_dy
    d.ellipse(
        [dot_cx - dot_d / 2, dot_cy - dot_d / 2, dot_cx + dot_d / 2, dot_cy + dot_d / 2],
        fill=dot,
    )
    return layer


def rounded_bg(size: int) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ImageDraw.Draw(canvas).rounded_rectangle([0, 0, size - 1, size - 1], radius=RADIUS, fill=BG)
    return canvas


def save(img: Image.Image, name: str) -> None:
    path = os.path.join(ASSETS, name)
    img.save(path)
    print(f"{name:32s} {img.size[0]}x{img.size[1]}")


def build() -> None:
    # 1) 런처 아이콘 — 둥근 다크 판 + 430px 글씨 (ApexQuant icon.png 와 같은 대문자 높이)
    icon = rounded_bg(1024)
    icon.alpha_composite(mark_layer(1024, 430, cap_center=455))
    save(icon, "icon.png")

    # 2) 적응형 전경 — 투명 배경 + 300px 글씨, 안전 원(지름 66%) 안쪽
    save(mark_layer(1024, 300, cap_center=473), "android-icon-foreground.png")

    # 3) 적응형 배경 — 단색 판
    save(Image.new("RGBA", (1024, 1024), BG), "android-icon-background.png")

    # 4) 모노크롬 — 같은 모양을 흰색만으로(테마 아이콘)
    save(mark_layer(1024, 300, color=(255, 255, 255, 255), dot=(255, 255, 255, 255), cap_center=473), "android-icon-monochrome.png")

    # 5) 스플래시 — ApexQuant 와 같이 배경 없이 글자만, icon.png 배치의 0.535배
    save(mark_layer(512, round(430 * 0.535), cap_center=round(455 * 0.535)), "splash-icon.png")

    # 6) 파비콘 — 둥근 판 위 39px(대문자 높이 27)
    fav = rounded_bg(64).resize((64, 64), Image.LANCZOS)
    fav.alpha_composite(mark_layer(64, 39))
    save(fav, "favicon.png")

    # 7) 검수용 비교 이미지 — ApexQuant 옆에 나란히
    aq = Image.open(os.path.join(ROOT, "..", "apexvault", "assets", "icon.png")).convert("RGBA")
    aq = aq.resize((320, 320), Image.LANCZOS)
    vg = icon.resize((320, 320), Image.LANCZOS)
    tile = Image.new("RGBA", (720, 400), (7, 8, 12, 255))
    tile.alpha_composite(aq, (30, 40))
    tile.alpha_composite(vg, (390, 40))
    outs = os.path.join(ROOT, "shots")
    os.makedirs(outs, exist_ok=True)
    tile.save(os.path.join(outs, "icon_compare_aq_vg.png"))
    print("shots/icon_compare_aq_vg.png  720x400")


if __name__ == "__main__":
    build()
