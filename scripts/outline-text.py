#!/usr/bin/env python3
"""Turn the <text> of a share picture into outlines, so it looks the same on any machine.

    python3 scripts/outline-text.py share.svg FONT-FOLDER > outlined.svg

Each <text> names its font file with data-font="name" (FONT-FOLDER/name.ttf). Needs fontTools.
"""
import html
import re
import sys

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

svg, folder = open(sys.argv[1], encoding='utf-8').read(), sys.argv[2]
fonts = {}


def outline(match):
    attrs = dict(re.findall(r'([\w-]+)="([^"]*)"', match.group(1)))
    name = attrs['data-font']
    font = fonts.setdefault(name, TTFont(f'{folder}/{name}.ttf'))
    glyphs, cmap, widths = font.getGlyphSet(), font.getBestCmap(), font['hmtx']
    scale = float(attrs['font-size']) / font['head'].unitsPerEm
    x, y, gap = float(attrs.get('x', 0)), float(attrs.get('y', 0)), float(attrs.get('letter-spacing', 0))
    pen = SVGPathPen(glyphs, ntos=lambda v: f'{v:.1f}'.rstrip('0').rstrip('.'))
    for ch in html.unescape(match.group(2)):
        glyph = cmap.get(ord(ch), '.notdef')
        glyphs[glyph].draw(TransformPen(pen, (scale, 0, 0, -scale, x, y)))
        x += widths[glyph][0] * scale + gap
    fill = f' style="fill:{attrs["fill"]}"' if 'fill' in attrs else ''
    return f'<path class="lettering"{fill} d="{pen.getCommands()}"/>'


sys.stdout.write(re.sub(r'<text ([^>]*)>([^<]*)</text>', outline, svg))
