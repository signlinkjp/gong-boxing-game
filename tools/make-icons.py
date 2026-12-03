"""GONG BOXING — 1024 のアイコン原画から Web / iOS 用の各サイズを作る。

    python3 tools/make-icons.py

原画は同梱のファイター画像（red.webp）とアリーナ画像から合成する。
- iOS App Store の 1024 は透過なし・角丸なし（角丸は iOS 側が付ける）。
- Web 用に 512 / 192 / 180（apple-touch-icon）を書き出す。
- スプラッシュは濃紺の地に中央の角丸アイコン。
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
W = 1024
FONT = '/usr/share/fonts/truetype/freefont/FreeSansBoldOblique.ttf'


def navy_bg():
    bg = Image.new('RGB', (W, W), '#070d18')
    px = bg.load()
    for y in range(W):
        t = y / W
        c = (int(7 + 26 * t), int(13 + 40 * t), int(24 + 62 * t))
        for x in range(0, W, 2):
            px[x, y] = c
            px[x + 1, y] = c
    canvas = bg.convert('RGBA')
    beams = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    bd = ImageDraw.Draw(beams)
    bd.polygon([(230, -80), (430, -80), (700, W), (230, W)], fill=(255, 238, 205, 22))
    bd.polygon([(600, -80), (760, -80), (1060, W), (760, W)], fill=(198, 224, 255, 16))
    canvas.alpha_composite(beams.filter(ImageFilter.GaussianBlur(45)))
    floor = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    ImageDraw.Draw(floor).ellipse((W * 0.02, W * 0.55, W * 1.06, W * 1.30), fill=(255, 126, 44, 88))
    canvas.alpha_composite(floor.filter(ImageFilter.GaussianBlur(110)))
    return canvas


def fitted(text, size, max_width):
    f = ImageFont.truetype(FONT, size)
    while f.getbbox(text)[2] - f.getbbox(text)[0] > max_width and size > 10:
        size -= 2
        f = ImageFont.truetype(FONT, size)
    return f


def title(canvas, y_gong=46, y_box=292, gong_size=230, box_size=58):
    f1 = fitted('GONG!!', gong_size, W - 110)
    f2 = fitted('BOXING', box_size, W - 330)
    layers = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(layers)
    b = f1.getbbox('GONG!!')
    x, y = (W - (b[2] - b[0])) // 2 - b[0], y_gong
    d.text((x, y), 'GONG!!', font=f1, fill=(255, 209, 94, 255), stroke_width=15, stroke_fill=(46, 13, 8, 255))
    b2 = f2.getbbox('BOXING')
    x2, y2 = (W - (b2[2] - b2[0])) // 2 - b2[0], y_box
    d.text((x2, y2), 'BOXING', font=f2, fill=(255, 255, 255, 255), stroke_width=8, stroke_fill=(9, 16, 30, 255))
    sh = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    sd.text((x + 11, y + 13), 'GONG!!', font=f1, fill=(0, 0, 0, 205))
    sd.text((x2 + 6, y2 + 8), 'BOXING', font=f2, fill=(0, 0, 0, 185))
    canvas.alpha_composite(sh.filter(ImageFilter.GaussianBlur(8)))
    canvas.alpha_composite(layers)
    return canvas


def add_art(canvas, art, height, y_top):
    w = int(art.width * height / art.height)
    art = art.resize((w, height), Image.LANCZOS)
    canvas.alpha_composite(art, ((W - w) // 2, y_top))


def build_master():
    red = Image.open(ROOT / 'red.webp').convert('RGBA')
    bust = red.crop((0, 0, red.width, int(red.height * 0.66)))
    c = navy_bg()
    add_art(c, bust, 720, 350)
    # 足元（アイコン下端）を暗くなじませる
    shade = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shade)
    for i in range(90):
        sd.line([(0, W - 90 + i), (W, W - 90 + i)], fill=(5, 9, 18, int(160 * (i / 90) ** 1.5)))
    c.alpha_composite(shade)
    c = title(c)
    return c.convert('RGB')


def main():
    icon1024 = build_master()
    (ROOT / 'assets' / 'icon').mkdir(parents=True, exist_ok=True)
    icon1024.save(ROOT / 'assets/icon/icon-1024.png', optimize=True)
    icon1024.save(ROOT / 'icon-1024.png', optimize=True)
    icon1024.resize((512, 512), Image.LANCZOS).save(ROOT / 'icon-512.png', optimize=True)
    icon1024.resize((192, 192), Image.LANCZOS).save(ROOT / 'icon-192.png', optimize=True)
    icon1024.resize((180, 180), Image.LANCZOS).save(ROOT / 'icon-180.png', optimize=True)

    ios_icon = ROOT / 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png'
    if ios_icon.parent.exists():
        icon1024.save(ios_icon, optimize=True)

    # スプラッシュ: 角の色を引き伸ばした背景＋中央の角丸アイコン
    N = 1366
    corners = Image.new('RGB', (2, 2))
    px = icon1024.load()
    corners.putpixel((0, 0), px[3, 3])
    corners.putpixel((1, 0), px[1020, 3])
    corners.putpixel((0, 1), px[3, 1020])
    corners.putpixel((1, 1), px[1020, 1020])
    bg = corners.resize((N, N), Image.BICUBIC)
    size = 320
    card = icon1024.resize((size, size), Image.LANCZOS).convert('RGBA')
    mask = Image.new('L', (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size - 1, size - 1), radius=70, fill=255)
    shadow = Image.new('RGBA', bg.size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle(
        ((N - size) // 2, (N - size) // 2 + 9, (N + size) // 2, (N + size) // 2 + 9),
        radius=70, fill=(4, 8, 18, 70))
    splash = bg.convert('RGBA')
    splash.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(16)))
    splash.paste(card, ((N - size) // 2, (N - size) // 2), mask)
    splash = splash.convert('RGB')
    for name in ('splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png'):
        splash.save(ROOT / 'assets/icon' / name, optimize=True)
        target = ROOT / 'ios/App/App/Assets.xcassets/Splash.imageset' / name
        if target.parent.exists():
            splash.save(target, optimize=True)
    print('icon 1024/512/192/180 + splash written')


if __name__ == '__main__':
    main()
