#!/usr/bin/env python3
"""로또 주간노트 — Android 런처 아이콘 + 원스토어 등록 이미지 세트 생성.
   실행: python3 work/lotto-weekly-note-android/tools/make_assets.py
"""
import os, math
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = "/workspace/work/lotto-weekly-note-android"
RES = os.path.join(ROOT, "app/src/main/res")
OUT = "/workspace/downloads/onestore-lotto-assets"
PREV = "/workspace/downloads"
FONT_DIR = "/workspace/work/phone-bridge/fonts"

F_XB = os.path.join(FONT_DIR, "NanumGothic-ExtraBold.ttf")
F_B = os.path.join(FONT_DIR, "NanumGothic-Bold.ttf")
F_R = os.path.join(FONT_DIR, "NanumGothic-Regular.ttf")

os.makedirs(OUT, exist_ok=True)


def font(path, size):
    return ImageFont.truetype(path, size)


def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def gradient(size, c1, c2, diagonal=True):
    w, h = size
    img = Image.new("RGB", (w, h), c1)
    px = img.load()
    if diagonal:
        n = w + h
        for y in range(h):
            for x in range(w):
                px[x, y] = lerp(c1, c2, (x + y) / n)
    else:
        for y in range(h):
            c = lerp(c1, c2, y / max(1, h - 1))
            for x in range(w):
                px[x, y] = c
    return img


def round_mask(size, radius):
    m = Image.new("L", size, 0)
    d = ImageDraw.Draw(m)
    d.rounded_rectangle([0, 0, size[0] - 1, size[1] - 1], radius=radius, fill=255)
    return m


def circle_mask(size):
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).ellipse([0, 0, size[0] - 1, size[1] - 1], fill=255)
    return m


def text_center(draw, xy, text, f, fill, anchor="mm", stroke=0, stroke_fill=None):
    draw.text(xy, text, font=f, fill=fill, anchor=anchor, stroke_width=stroke, stroke_fill=stroke_fill)


def make_app_icon(size=512, with_sub=True):
    """정사각형(전체 채움) 앱 아이콘 — 파랑 그라데이션 + 645 + 작은 이름."""
    img = gradient((size, size), (30, 58, 138), (59, 130, 246)).convert("RGBA")
    # 우상단 밝은 원형 하이라이트
    hl = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    hd = ImageDraw.Draw(hl)
    r = int(size * 0.52)
    hd.ellipse([int(size * 0.56), -int(size * 0.30), int(size * 0.56) + r, -int(size * 0.30) + r], fill=(255, 255, 255, 34))
    hl = hl.filter(ImageFilter.GaussianBlur(int(size * 0.03)))
    img.alpha_composite(hl)
    d = ImageDraw.Draw(img)
    # 흰 테두리 라운드 프레임(로고 느낌)
    bw = max(3, int(size * 0.028))
    m = int(size * 0.085)
    d.rounded_rectangle([m, m, size - m, size - m], radius=int(size * 0.19), outline=(255, 255, 255, 235), width=bw)
    # 645
    f645 = font(F_XB, int(size * (0.36 if with_sub else 0.34)))
    cy = int(size * (0.44 if with_sub else 0.50))
    text_center(d, (size // 2, cy), "645", f645, (255, 255, 255, 255))
    if with_sub:
        fsub = font(F_B, int(size * 0.082))
        text_center(d, (size // 2, int(size * 0.70)), "로또 주간노트", fsub, (255, 255, 255, 240))
        # 작은 공 3개 포인트
        cols = [(249, 178, 0), (37, 99, 235), (14, 159, 110)]
        rr = int(size * 0.026)
        for i, c in enumerate(cols):
            x = size // 2 + (i - 1) * int(size * 0.10)
            y = int(size * 0.795)
            d.ellipse([x - rr, y - rr, x + rr, y + rr], fill=c + (255,), outline=(255, 255, 255, 220), width=max(1, size // 256))
    return img


def make_adaptive_foreground(size=432):
    """적응형 아이콘 전경(투명 배경, 안전영역 중앙에 645)."""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    f645 = font(F_XB, int(size * 0.30))
    text_center(d, (size // 2, size // 2), "645", f645, (255, 255, 255, 255))
    return img


def save_launcher_icons():
    base = make_app_icon(512, with_sub=False)
    for dpi, px in [("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)]:
        d = os.path.join(RES, "mipmap-" + dpi)
        os.makedirs(d, exist_ok=True)
        # 둥근 모서리 레거시 아이콘
        ic = base.resize((px, px), Image.LANCZOS)
        ic.putalpha(round_mask((px, px), max(6, int(px * 0.22))))
        ic.save(os.path.join(d, "ic_launcher.png"))
        rd = base.resize((px, px), Image.LANCZOS)
        rd.putalpha(circle_mask((px, px)))
        rd.save(os.path.join(d, "ic_launcher_round.png"))
    # 적응형 전경(432px, drawable-nodpi)
    fg = make_adaptive_foreground(432)
    fg_dir = os.path.join(RES, "drawable-nodpi")
    os.makedirs(fg_dir, exist_ok=True)
    fg.save(os.path.join(fg_dir, "ic_launcher_foreground.png"))

    # adaptive icon xml
    anydpi = os.path.join(RES, "mipmap-anydpi-v26")
    os.makedirs(anydpi, exist_ok=True)
    xml = """<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
"""
    for name in ("ic_launcher.xml", "ic_launcher_round.xml"):
        with open(os.path.join(anydpi, name), "w", encoding="utf-8") as f:
            f.write(xml)
    # adaptive background drawable (그라데이션)
    bg = """<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <gradient
        android:angle="315"
        android:startColor="#1e3a8a"
        android:centerColor="#2563eb"
        android:endColor="#3b82f6"
        android:type="linear" />
</shape>
"""
    with open(os.path.join(RES, "drawable", "ic_launcher_background.xml"), "w", encoding="utf-8") as f:
        f.write(bg)


# ─────────────────────── 원스토어 스토어 이미지 ───────────────────────
def save_store_icon():
    ic = make_app_icon(512, with_sub=True).convert("RGB")
    ic.save(os.path.join(OUT, "icon-512x512.png"), optimize=True)
    # 웹 자산 아이콘도 같은 디자인으로 교체 (PWA/WebView 파비콘)
    ic192 = ic.resize((192, 192), Image.LANCZOS)
    ic192.save(os.path.join(ROOT, "app/src/main/assets/www/icon-192.png"), optimize=True)
    ic.save(os.path.join(ROOT, "app/src/main/assets/www/icon-512.png"), optimize=True)


def draw_ball(img, cx, cy, r, num, color):
    """RGBA 이미지에 반투명 하이라이트까지 합성해서 공을 그린다."""
    ov = Image.new("RGBA", img.size, (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    od.ellipse([cx - r, cy - r, cx + r, cy + r], fill=color + (255,))
    od.ellipse([cx - r * 0.55, cy - r * 0.62, cx - r * 0.05, cy - r * 0.12], fill=(255, 255, 255, 80))
    img.alpha_composite(ov)
    d = ImageDraw.Draw(img)
    f = font(F_XB, int(r * 1.05))
    text_center(d, (cx, cy + r * 0.04), str(num), f, (255, 255, 255, 255))


BALL_COLORS = {1: (245, 158, 11), 2: (37, 99, 235), 3: (220, 38, 38), 4: (100, 116, 139), 5: (22, 163, 74)}


def ball_color(n):
    return BALL_COLORS[1 if n <= 10 else 2 if n <= 20 else 3 if n <= 30 else 4 if n <= 40 else 5]


def save_feature_graphic():
    W, H = 1024, 578
    img = gradient((W, H), (23, 49, 122), (59, 130, 246)).convert("RGBA")
    hl = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    hd = ImageDraw.Draw(hl)
    hd.ellipse([640, -220, 1180, 320], fill=(255, 255, 255, 30))
    hd.ellipse([-160, 360, 300, 820], fill=(255, 255, 255, 18))
    hl = hl.filter(ImageFilter.GaussianBlur(40))
    img.alpha_composite(hl)
    d = ImageDraw.Draw(img)

    # 좌측 텍스트 (하단 165px 오버레이 영역은 비워 둔다)
    d.text((64, 62), "로또 주간노트", font=font(F_XB, 80), fill=(255, 255, 255, 255))
    d.text((68, 164), "로또 6/45 · 연금복권 720+ 주간 통계", font=font(F_B, 30), fill=(219, 234, 254, 255))
    chips = ["실제 당첨 통계 기반", "게임별 추출 근거", "구매 타이밍 · 캘린더 알림"]
    cy = 232
    for c in chips:
        f = font(F_B, 23)
        tw = d.textlength(c, font=f)
        ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        od = ImageDraw.Draw(ov)
        od.rounded_rectangle([66, cy, 66 + tw + 40, cy + 46], radius=23, fill=(255, 255, 255, 42), outline=(255, 255, 255, 120), width=2)
        img.alpha_composite(ov)
        d = ImageDraw.Draw(img)
        d.text((66 + 20, cy + 23), c, font=f, fill=(255, 255, 255, 255), anchor="lm")
        cy += 56

    # 우측: 아이콘 + 공 6개
    icon = make_app_icon(512, with_sub=False).convert("RGBA").resize((188, 188), Image.LANCZOS)
    icon.putalpha(round_mask((188, 188), 42))
    img.alpha_composite(icon, (768, 34))
    nums = [4, 14, 16, 23, 31, 45]
    r = 26
    bx = 590
    for i, n in enumerate(nums):
        draw_ball(img, bx + i * 60, 300, r, n, ball_color(n))
    d = ImageDraw.Draw(img)
    text_center(d, (bx + 150, 356), "동행복권 1255회 실제 당첨번호", font(F_R, 20), (219, 234, 254, 235))
    img.convert("RGB").save(os.path.join(OUT, "feature-graphic-1024x578.png"), optimize=True)


def compose_screenshot(preview_path, headline_lines, out_name, accent=(30, 58, 138), sub=None):
    W, H = 720, 1280
    img = gradient((W, H), accent, (37, 99, 235)).convert("RGBA")
    hl = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    hd = ImageDraw.Draw(hl)
    hd.ellipse([420, -200, 900, 280], fill=(255, 255, 255, 26))
    hl = hl.filter(ImageFilter.GaussianBlur(40))
    img.alpha_composite(hl)
    d = ImageDraw.Draw(img)

    # 헤드라인
    y = 44
    fh = font(F_XB, 46 if max(len(s) for s in headline_lines) <= 18 else 40)
    for line in headline_lines:
        text_center(d, (W // 2, y + 30), line, fh, (255, 255, 255, 255))
        y += 62
    if sub:
        text_center(d, (W // 2, y + 22), sub, font(F_B, 24), (219, 234, 254, 235))
        y += 44
    top = y + 18

    # 미리보기 스크린샷 (390x844@2 = 780x1688)
    shot = Image.open(preview_path).convert("RGBA")
    max_h = H - top - 26
    scale = min(560 / shot.width, max_h / shot.height)
    sw, sh = int(shot.width * scale), int(shot.height * scale)
    shot = shot.resize((sw, sh), Image.LANCZOS)
    shot.putalpha(round_mask((sw, sh), 30))
    # 그림자
    shadow = Image.new("RGBA", (sw + 60, sh + 60), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.rounded_rectangle([30, 36, 30 + sw, 36 + sh], radius=30, fill=(4, 12, 40, 90))
    shadow = shadow.filter(ImageFilter.GaussianBlur(16))
    px = (W - sw) // 2
    img.alpha_composite(shadow, (px - 30, top - 30))
    img.alpha_composite(shot, (px, top))
    # 폰 프레임 테두리
    d.rounded_rectangle([px - 2, top - 2, px + sw + 2, top + sh + 2], radius=30, outline=(255, 255, 255, 140), width=3)
    img.convert("RGB").save(os.path.join(OUT, out_name), optimize=True)


def save_screenshots():
    qa = os.path.join(ROOT, "tools/qa_out")
    shots = [
        ("store-1-lotto-top.png", ["최근 50회 실제 통계로", "이번 주 로또 6/45"], "screenshot-1-portrait-720x1280.png", (30, 58, 138), "홀짝·고저·합계·연번까지 맞춘 밸런스 조합"),
        ("store-2-lotto-results.png", ["게임마다 추출 근거를", "한 줄로 확인"], "screenshot-2-portrait-720x1280.png", (29, 78, 216), "다출현 · 장기 미출현 · 이웃수 · 홀짝 · 합계"),
        ("store-3-pension.png", ["연금복권 720+", "조합·당첨 구조까지"], "screenshot-3-portrait-720x1280.png", (13, 110, 110), "조·끝자리 옵션과 1~5조 세트 안내"),
        ("store-4-timing-alerts.png", ["구매 타이밍·알림을", "캘린더에 매주 반복"], "screenshot-4-portrait-720x1280.png", (49, 46, 129), "요일·시간대 판매 집중도 · .ics 캘린더"),
        ("store-5-stats-deep.png", ["심층 통계 — 끝수·이웃수", "· 구간 · AC · 합계"], "screenshot-5-portrait-720x1280.png", (7, 89, 133), "최근 10회/20회 조회 기간 전환"),
        ("store-6-paywall.png", ["라이트·스탠다드·프로", "3단계 멤버십"], "screenshot-6-portrait-720x1280.png", (30, 58, 138), "원스토어 정기 구독 · 언제든 해지"),
    ]
    for name, lines, out, acc, sub in shots:
        p = os.path.join(qa, name)
        if not os.path.exists(p):
            print("MISSING store screen:", p)
            continue
        compose_screenshot(p, lines, out, acc, sub)
        print("made", out)


if __name__ == "__main__":
    save_launcher_icons()
    save_store_icon()
    save_feature_graphic()
    save_screenshots()
    print("done")
