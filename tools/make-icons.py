"""FIVE PUNCH!! — 原画（金枠つき JPG）から Web / iOS 用の各サイズを作る。

    python3 tools/make-icons.py

原画は `assets/icon/source-icon.jpg`（角丸の金枠の外側が黒い正方形）。
- 四隅の黒い余白は、枠の内側の色をにじませて埋める（黒が一切残らない）。
- iOS App Store の 1024 は透過なし・角丸なし（角丸は iOS 側が付ける）。
- Web 用に 512 / 192 / 180（apple-touch-icon）を書き出す。
- スプラッシュはアイコンの角の色を引き伸ばした地に中央の角丸アイコン。
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'assets' / 'icon' / 'source-icon.jpg'
W = 1024


def corner_wedges(rgb):
    """枠の外側（四隅の黒）のマスク。角から繋がった暗い画素だけを拾う。"""
    lum = rgb.mean(axis=2)
    dark = lum < 22
    seen = np.zeros_like(dark)
    seen[0, :] = dark[0, :]
    seen[-1, :] = dark[-1, :]
    seen[:, 0] = dark[:, 0]
    seen[:, -1] = dark[:, -1]
    while True:
        grown = seen.copy()
        grown[:-1, :] |= seen[1:, :]
        grown[1:, :] |= seen[:-1, :]
        grown[:, :-1] |= seen[:, 1:]
        grown[:, 1:] |= seen[:, :-1]
        grown &= dark
        if np.array_equal(grown, seen):
            break
        seen = grown
    return seen


def inpaint(values, mask, rounds=400):
    """マスク内を、外側の画素の平均をにじませて埋める。"""
    work = values.astype(np.float32).copy()
    known = ~mask
    work[~known] = 0.0
    for _ in range(rounds):
        if known.all():
            break
        acc = np.zeros_like(work)
        cnt = np.zeros(work.shape[:2], dtype=np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                acc += np.roll(np.roll(work * known[..., None], dy, 0), dx, 1)
                cnt += np.roll(np.roll(known.astype(np.float32), dy, 0), dx, 1)
        fresh = (~known) & (cnt > 0)
        work[fresh] = (acc / np.maximum(cnt, 1e-6)[..., None])[fresh]
        known = known | fresh
    return np.clip(work, 0, 255).astype(np.uint8), known


def build_master():
    src = Image.open(SOURCE).convert('RGB')
    rgb = np.asarray(src)
    wedge = corner_wedges(rgb)
    filled, covered = inpaint(rgb, wedge)
    assert covered.all(), 'corner wedges were not filled'
    img = Image.fromarray(filled)
    # 埋めた境目をなじませる
    soft = img.filter(ImageFilter.GaussianBlur(6))
    img = Image.composite(soft, img, Image.fromarray((wedge * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5)))
    # 原画の四隅に残る 1px の黒を消すため、ごくわずかに内側を使う
    margin = 2
    img = img.crop((margin, margin, img.width - margin, img.height - margin))
    return img.resize((W, W), Image.LANCZOS).convert('RGB')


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
    size = 340
    card = icon1024.resize((size, size), Image.LANCZOS).convert('RGBA')
    mask = Image.new('L', (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size - 1, size - 1), radius=74, fill=255)
    shadow = Image.new('RGBA', bg.size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle(
        ((N - size) // 2, (N - size) // 2 + 9, (N + size) // 2, (N + size) // 2 + 9),
        radius=74, fill=(4, 8, 18, 70))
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
