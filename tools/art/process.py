#!/usr/bin/env python3
"""Turn the raw AI pictures in art-src/final into game-ready PNGs, and draw the simple UI shapes.

  python3 tools/art/process.py

Writes the same files to two places:
  assets/resources/art/atlas/   <- has an Auto Atlas (.pac): packed into one texture at build time
  assets/bench/single/          <- no atlas: every PNG stays its own texture (DrawCall comparison only)
Background: assets/resources/art/bg/bg_cloud.jpg (too big for the atlas, kept separate on purpose)
"""
import pathlib
import shutil

from PIL import Image, ImageDraw, ImageFilter

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = ROOT / 'art-src' / 'final'
ATLAS = ROOT / 'assets' / 'resources' / 'art' / 'atlas'
SINGLE = ROOT / 'assets' / 'bench' / 'single'
BG = ROOT / 'assets' / 'resources' / 'art' / 'bg'

SIZES = {'bake_': 128, 'cream_': 128, 'choco_': 128, 'gen_': 128, 'cus_': 160, 'ic_': 96}


def target_size(name):
    for prefix, size in SIZES.items():
        if name.startswith(prefix):
            return size
    return None


def fit_icon(path, size):
    im = Image.open(path).convert('RGBA')
    alpha = im.getchannel('A')
    # 去掉几乎透明的杂点，裁掉四周空白
    alpha = alpha.point(lambda v: 0 if v < 10 else v)
    im.putalpha(alpha)
    bbox = alpha.point(lambda v: 255 if v > 40 else 0).getbbox()
    im = im.crop(bbox)
    inner = int(size * 0.94)
    scale = inner / max(im.width, im.height)
    im = im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.LANCZOS)
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    out.alpha_composite(im, ((size - im.width) // 2, (size - im.height) // 2))
    return out


def rounded(w, h, r, fill=(255, 255, 255, 255), outline=None, width=0):
    s = 4  # 超采样，边缘更平滑
    im = Image.new('RGBA', (w * s, h * s), (0, 0, 0, 0))
    ImageDraw.Draw(im).rounded_rectangle([0, 0, w * s - 1, h * s - 1], r * s, fill=fill, outline=outline, width=width * s)
    return im.resize((w, h), Image.LANCZOS)


def ui_shapes():
    shapes = {}
    # 9 宫格底板（白色，代码里用 color 染成各种颜色；切片边距 24）
    shapes['ui_round'] = rounded(64, 64, 22)
    # 棋盘格子：白底 + 下沿一圈浅灰，染色后有一点立体感
    tile = rounded(96, 96, 20, fill=(226, 222, 230, 255))
    tile.alpha_composite(rounded(96, 90, 20), (0, 0))
    shapes['ui_tile'] = tile
    # 选中框（描边）
    shapes['ui_frame'] = rounded(96, 96, 22, fill=(0, 0, 0, 0), outline=(255, 255, 255, 255), width=6)
    # 圆形、红点、进度条
    c = Image.new('RGBA', (256, 256), (0, 0, 0, 0))
    ImageDraw.Draw(c).ellipse([0, 0, 255, 255], fill=(255, 255, 255, 255))
    shapes['ui_circle'] = c.resize((64, 64), Image.LANCZOS)
    d = Image.new('RGBA', (128, 128), (0, 0, 0, 0))
    dd = ImageDraw.Draw(d)
    dd.ellipse([0, 0, 127, 127], fill=(255, 255, 255, 255))
    dd.ellipse([14, 14, 113, 113], fill=(244, 67, 84, 255))
    shapes['ui_dot'] = d.resize((28, 28), Image.LANCZOS)
    shapes['ui_bar'] = rounded(40, 20, 10)
    # 绿色对勾（订单可交付）
    k = Image.new('RGBA', (256, 256), (0, 0, 0, 0))
    kd = ImageDraw.Draw(k)
    kd.ellipse([0, 0, 255, 255], fill=(255, 255, 255, 255))
    kd.ellipse([16, 16, 239, 239], fill=(92, 196, 120, 255))
    kd.line([(70, 132), (112, 174), (190, 90)], fill=(255, 255, 255, 255), width=30, joint='curve')
    shapes['ui_check'] = k.resize((48, 48), Image.LANCZOS)
    # 拖拽时的影子
    sh = Image.new('RGBA', (128, 48), (0, 0, 0, 0))
    ImageDraw.Draw(sh).ellipse([8, 8, 120, 40], fill=(60, 30, 60, 110))
    shapes['ui_shadow'] = sh.filter(ImageFilter.GaussianBlur(4))
    return shapes


def main():
    for d in (ATLAS, SINGLE, BG):
        d.mkdir(parents=True, exist_ok=True)
    count = 0
    for path in sorted(SRC.glob('*.png')):
        name = path.stem
        size = target_size(name)
        if not size:
            continue
        fit_icon(path, size).save(ATLAS / (name + '.png'), optimize=True)
        count += 1
    for name, im in ui_shapes().items():
        im.save(ATLAS / (name + '.png'), optimize=True)
        count += 1
    # 对比用的「不合图」版本：同样的 PNG 复制一份到 bench bundle
    for p in ATLAS.glob('*.png'):
        shutil.copyfile(p, SINGLE / p.name)
    bg = Image.open(SRC / 'bg_cloud.png').convert('RGB')
    w, h = 720, 1280
    scale = max(w / bg.width, h / bg.height)
    bg = bg.resize((round(bg.width * scale), round(bg.height * scale)), Image.LANCZOS)
    left, top = (bg.width - w) // 2, (bg.height - h) // 2
    bg.crop((left, top, left + w, top + h)).save(BG / 'bg_cloud.jpg', quality=84, optimize=True)
    print('icons/shapes:', count, '-> atlas + single; bg ok')


if __name__ == '__main__':
    main()
