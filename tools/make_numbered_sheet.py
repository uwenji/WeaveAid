#!/usr/bin/env python3
"""Write icons/source/weave-icons-numbered.svg: every icon with its index number, in the colours of the app, once on
the light and once on the dark background. For Illustrator, Affinity Designer, Inkscape or Figma (1 unit = 1 pt).

    python3 weave/tools/make_numbered_sheet.py [--force]

Since 5 December 2026 the sheet in icons/source/ is Ji's own drawing (edited in Illustrator; the icon files are cut
from it with `node weave/tools/split_icon_sheet.js --numbered`). This script would write over it, so it stops unless
--force is given: use that only to start a new sheet from the icon files.

Read from icons/<name>.svg and icons/icons.json (the number is "no"). Ten icons a row, in the order of the numbers, so
number 37 is row 4, column 7. Every colour is a plain fill or stroke on the shape, so each icon can be recoloured by
hand: black of the file becomes the ink, grey the blue second tone, white the colour behind the icon.

The light block has the frames and labels tools/split_icon_sheet.js reads, so a sheet edited from this one can be cut
into icon files again; the dark block (the group "dark") is left out by the splitter.
"""
import sys
import json
import re
from pathlib import Path
from xml.sax.saxutils import escape

ICONS = Path(__file__).resolve().parent.parent / 'icons'
OUT = ICONS / 'source' / 'weave-icons-numbered.svg'
COLS, PX, PY, M, GAP, TOP = 10, 46, 48, 24, 36, 58
MODES = {
    'light': dict(bg='#fbfbfa', ink='#212324', tone='#2973c7', text='#212324', dim='#70737a', title='LIGHT', sub='on the light panel colour #fbfbfa: ink #212324, blue #2973c7'),
    'dark': dict(bg='#26282c', ink='#e4e5e3', tone='#6aa6e8', text='#e4e5e3', dim='#9a9ea6', title='DARK', sub='on the dark panel colour #26282c: ink #e4e5e3, blue #6aa6e8'),
}
FONT = 'font-family="Arial, Helvetica, sans-serif"'


def art(name, c):
    t = (ICONS / f'{name}.svg').read_text(encoding='utf-8')
    inner = re.search(r'<svg\b[^>]*>(.*)</svg>', t, re.S).group(1)
    inner = re.sub(r'<title>.*?</title>', '', inner, flags=re.S).strip()

    def paint(m):
        v = m.group(2).lower()
        if v == 'none': return m.group(0)
        if v in ('#000000', '#000', 'black', 'currentcolor'): v = c['ink']
        elif v in ('#ffffff', '#fff', 'white'): v = c['bg']
        else: v = c['tone']
        return f'{m.group(1)}="{v}"'
    return re.sub(r'\b(fill|stroke)="([^"]+)"', paint, inner)


def main():
    if OUT.exists() and '--force' not in sys.argv:
        sys.exit(f'{OUT} is the sheet Ji draws on: not written over (give --force to make a new one from the icon files)')
    icons = sorted(json.loads((ICONS / 'icons.json').read_text(encoding='utf-8')), key=lambda x: x['no'])
    rows = -(-max(x['no'] for x in icons) // COLS)
    BW, BH = COLS * PX, rows * PY
    W, H = M * 2 + BW * 2 + GAP, TOP + BH + M
    out = [f'<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">\n<title>Weave icons, numbered, light and dark</title>']
    for b, (mode, c) in enumerate(MODES.items()):
        bx = M + b * (BW + GAP)
        guides, labels, arts = [], [], []
        for x in icons:
            i = x['no'] - 1
            cx, cy = bx + (i % COLS) * PX + 11, TOP + (i // COLS) * PY + 10
            guides.append(f'<rect x="{cx}" y="{cy}" width="24" height="24"/>')
            labels.append(f'<text x="{cx}" y="{cy - 2.2}" font-size="4.4" font-weight="bold" fill="{c["text"]}">{x["no"]:02d}</text>'
                          f'<text x="{cx + 12}" y="{cy + 29.5}" font-size="3.3" text-anchor="middle" fill="{c["dim"]}">{escape(x["name"])}</text>')
            arts.append(f'<g id="{mode[0]}{x["no"]:02d}-{x["name"]}" transform="translate({cx} {cy})">{art(x["name"], c)}</g>')
        out.append(f'<g id="{mode}">\n<rect id="{mode}-background" x="{bx - 12}" y="12" width="{BW + 24}" height="{H - 24}" rx="6" fill="{c["bg"]}"/>\n'
                   f'<g id="{mode}-notes" {FONT}><text x="{bx}" y="32" font-size="8" font-weight="bold" fill="{c["text"]}">{c["title"]}</text><text x="{bx}" y="41" font-size="3.6" fill="{c["dim"]}">{escape(c["sub"])}. The number is the icon\'s index; the name is its file in weave/icons/.</text></g>\n'
                   f'<g id="{mode}-guides" fill="none" stroke="#2f94d3" stroke-width="0.15">\n' + '\n'.join(guides) + '\n</g>\n'
                   f'<g id="{mode}-labels" {FONT}>\n' + '\n'.join(labels) + '\n</g>\n'
                   f'<g id="{mode}-icons">\n' + '\n'.join(arts) + '\n</g>\n</g>')
    out.append('</svg>\n')
    OUT.write_text('\n'.join(out), encoding='utf-8')
    print(f'numbered sheet: {len(icons)} icons, {W} × {H} · {OUT}')


if __name__ == '__main__':
    main()
