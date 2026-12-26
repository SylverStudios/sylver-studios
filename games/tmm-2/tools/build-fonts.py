"""Rasterises the OFL fonts in tools/fonts into BMFont sheets for Phaser.

Run: python3 tools/build-fonts.py (needs Pillow and numpy)
"""

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).parent
OUT = HERE.parent / "public" / "fonts"
CHARS = [chr(c) for c in range(32, 127)] + list("’‘“”–—…×•é¢º‐")
INK = (38, 14, 20)


def ramp(height, top, bottom):
    t = np.linspace(0, 1, height)[:, None]
    return (np.array(top) * (1 - t) + np.array(bottom) * t).round().astype(np.uint8)


def build(name, file, size, scale=1, outline=1, shadow=0, colours=None, steady=False):
    """steady gives every digit the widest one's width, so a running count holds still."""
    font = ImageFont.truetype(str(HERE / "fonts" / file), size)
    ascent, descent = font.getmetrics()
    height = ascent + descent
    glyphs = []
    widest = max(round(font.getlength(digit)) for digit in "0123456789")
    for char in CHARS:
        glyph = "-" if char == "‐" else char
        natural = round(font.getlength(glyph))
        advance = widest if steady and char.isdigit() else natural
        mask = Image.new("L", (max(1, advance) + 4, height), 0)
        ImageDraw.Draw(mask).text((2 + (advance - natural) // 2, 0), glyph, font=font, fill=255)
        ink = np.array(mask) > 127
        ink = ink.repeat(scale, 0).repeat(scale, 1)
        pad = outline + shadow
        body = np.pad(ink, pad)
        edge = body.copy()
        for dy in range(-outline, outline + 1):
            for dx in range(-outline, outline + 1):
                edge |= np.roll(body, (dy, dx), (0, 1))
        for drop in range(1, shadow + 1):
            edge |= np.roll(edge, 1, 0)
        rgba = np.zeros((*body.shape, 4), np.uint8)
        rgba[edge] = (*INK, 255)
        if colours:
            rows = ramp(ink.shape[0], *colours)
            tint = np.zeros((*body.shape, 3), np.uint8)
            tint[pad : pad + len(rows)] = rows[:, None]
            rgba[body, :3] = tint[body]
        else:
            rgba[body, :3] = 255
        glyphs.append((char, advance * scale, 2 * scale + pad, rgba))

    width, x, y, row = 256 if scale * size < 20 else 512, 0, 0, 0
    places = []
    for char, advance, left, rgba in glyphs:
        h, w = rgba.shape[:2]
        if x + w + 1 > width:
            x, y, row = 0, y + row + 1, 0
        places.append((char, advance, left, rgba, x, y))
        x, row = x + w + 1, max(row, h)
    sheet = np.zeros((y + row, width, 4), np.uint8)
    lines = []
    for char, advance, left, rgba, gx, gy in places:
        h, w = rgba.shape[:2]
        sheet[gy : gy + h, gx : gx + w] = rgba
        lines.append(
            f'<char id="{ord(char)}" x="{gx}" y="{gy}" width="{w}" height="{h}" '
            f'xoffset="{-left}" yoffset="{-(outline + shadow)}" xadvance="{advance}" page="0" chnl="15"/>'
        )
    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray(sheet).save(OUT / f"{name}.png", optimize=True)
    line = height * scale
    (OUT / f"{name}.xml").write_text(
        f'<?xml version="1.0"?>\n<font>\n<info face="{name}" size="{size * scale}"/>\n'
        f'<common lineHeight="{line}" base="{ascent * scale}" scaleW="{width}" scaleH="{sheet.shape[0]}" pages="1"/>\n'
        f'<pages><page id="0" file="{name}.png"/></pages>\n<chars count="{len(lines)}">\n'
        + "\n".join(lines)
        + "\n</chars>\n</font>\n"
    )
    return sheet


build("label", "Silkscreen-Regular.ttf", 8, steady=True)
build("label-plain", "Silkscreen-Regular.ttf", 8, outline=0, steady=True)
build("title", "Jersey10-Regular.ttf", 20, shadow=1, steady=True)
build("title-plain", "Jersey10-Regular.ttf", 20, outline=0, steady=True)
build("body", "Galmuri9.ttf", 10, outline=0, steady=True)
build("body-small", "Galmuri7.ttf", 8, outline=0, steady=True)
build("cash", "Jersey10-Regular.ttf", 20, scale=2, shadow=2, steady=True, colours=((255, 247, 170), (240, 160, 20)))
