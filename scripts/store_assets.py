"""볼트가드 Play 스토어 등록정보 에셋 생성 — 아이콘 512, 피처 그래픽 1024x500, 휴대전화 스크린샷 1080x1920."""
import os

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = "/workspace/store-assets/vaultguard"
BG = (11, 13, 18)          # #0B0D12
WHITE = (255, 255, 255)
GRAY = (150, 160, 175)
GREEN = (16, 185, 129)     # #10B981
OXANIUM = os.path.join(ROOT, "app/assets/fonts/Oxanium-ExtraBold.ttf")
PRETEND_B = "/workspace/fonts/Pretendard-Bold.otf"
PRETEND_SB = "/workspace/fonts/Pretendard-SemiBold.otf"


def ensure_out():
    os.makedirs(f"{OUT}/screenshots", exist_ok=True)


def icon():
    im = Image.open(os.path.join(ROOT, "app/assets/icon.png")).convert("RGBA")
    bg = Image.new("RGB", im.size, BG)
    bg.paste(im, (0, 0), im)
    bg.resize((512, 512), Image.LANCZOS).save(f"{OUT}/icon_512.png", optimize=True)


def feature():
    W, H = 1024, 500
    canvas = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(canvas)

    # 은은한 에메랄드 그라데이션 (오른쪽 아래)
    glow = Image.new("RGB", (W, H), BG)
    gd = ImageDraw.Draw(glow)
    for r in range(420, 0, -6):
        a = int(34 * (1 - r / 420))
        gd.ellipse([W - 240 - r, H - 120 - r, W - 240 + r, H - 120 + r], fill=(a // 3, a, a * 2 // 3))
    canvas = Image.blend(canvas, glow, 0.55)
    d = ImageDraw.Draw(canvas)

    # 왼쪽: 앱 아이콘 (VG. 타이포)
    ic = Image.open(f"{OUT}/icon_512.png").convert("RGB").resize((300, 300), Image.LANCZOS)
    canvas.paste(ic, (64, 100))
    d.rounded_rectangle([64, 100, 364, 400], radius=66, outline=(38, 44, 55), width=3)

    # 오른쪽: 워드마크 + 한 줄 카피 (남은 폭 540px 에 맞춰 크기 자동 축소)
    f_sub = ImageFont.truetype(PRETEND_SB, 38)
    f_kr = ImageFont.truetype(PRETEND_B, 44)
    size = 96
    while size > 40:
        f_word = ImageFont.truetype(OXANIUM, size)
        if d.textlength("VAULTGUARD", font=f_word) <= 520:
            break
        size -= 2
    d.text((430, 122), "VAULTGUARD", font=f_word, fill=WHITE)
    d.rounded_rectangle([434, 236, 500, 244], radius=4, fill=GREEN)
    d.text((430, 272), "내 폰과 지갑,", font=f_kr, fill=WHITE)
    d.text((430, 326), "10초 보안 진단", font=f_kr, fill=WHITE)
    d.text((430, 396), "승인 · 원격제어 · 스미싱 한 번에", font=f_sub, fill=GRAY)
    canvas.save(f"{OUT}/feature_graphic_1024x500.png", optimize=True)


CAPS = [
    ("30_home", "내 폰과 지갑,\n10초 보안 진단", "기기 · 지갑 승인 · 피싱을 한 번에 점수로"),
    ("37_btc_result", "지갑 승인,\n위험한 것만 골라서", "무제한 승인 · 의심 컨트랙트 · 승인 시각"),
    ("43_compare_detail", "송금 주소가 바뀌었으면\n바로 알려 줍니다", "원본과 붙여넣은 주소를 글자 단위로 대조"),
    ("46_device_remote_all", "몰래 깔린 원격제어 앱,\n전수 점검", "접근성 서비스 · 원격제어 22종 · 화면 덮기"),
    ("40_sol_delegates", "무제한 승인과\n수상한 컨트랙트 표시", "GoPlus 공개 데이터로 승인 위험을 분석"),
    ("31_sos", "이상할 때\n긴급 대응 순서", "지갑 이동 · 승인 취소 · 신고까지 한 화면"),
]


def screenshots():
    W, H = 1080, 1920
    f_title = ImageFont.truetype(PRETEND_B, 74)
    f_sub = ImageFont.truetype(PRETEND_SB, 40)
    for i, (name, title, sub) in enumerate(CAPS, start=1):
        src = Image.open(os.path.join(ROOT, "shots/v3", f"{name}.png")).convert("RGB")
        canvas = Image.new("RGB", (W, H), BG)
        d = ImageDraw.Draw(canvas)

        y = 104
        for line in title.split("\n"):
            y += 0
        lines = title.split("\n")

        top_of_card = 104 + 92 * len(lines) + 6 + 52 + 84
        avail_h = H - top_of_card - 40
        scale = min(avail_h / src.height, (W - 150) / src.width)
        nw, nh = int(src.width * scale), int(src.height * scale)
        im = src.resize((nw, nh), Image.LANCZOS)
        px, py = (W - nw) // 2, top_of_card + (avail_h - nh) // 2

        # 스크린샷 뒤 그림자 카드 (텍스트보다 먼저 그려 텍스트가 흐려지지 않게)
        d.rounded_rectangle([px - 14, py - 14, px + nw + 14, py + nh + 14], radius=44, fill=(22, 26, 33))

        y = 104
        for line in lines:
            d.text((W // 2, y), line, font=f_title, fill=WHITE, anchor="ma")
            y += 92
        y += 6
        d.text((W // 2, y), sub, font=f_sub, fill=GRAY, anchor="ma")

        canvas.paste(im, (px, py), None)

        out = f"{OUT}/screenshots/{i:02d}_{name}.png"
        canvas.save(out, optimize=True)
        print(out, canvas.size)


if __name__ == "__main__":
    ensure_out()
    icon()
    feature()
    screenshots()
    for f in ["icon_512.png", "feature_graphic_1024x500.png"]:
        print(f, Image.open(f"{OUT}/{f}").size)
