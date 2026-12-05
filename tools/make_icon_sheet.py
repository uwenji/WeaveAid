#!/usr/bin/env python3
"""Write ONE editable drawing of all toolbar icons: weave/icons/source/weave-icons.svg, for Illustrator, Affinity
Designer, Inkscape or Figma (all open SVG as vector artwork, 1 unit = 1 pt).

    pip install picosvg        # once (make_icons.py needs it)
    python3 weave/tools/make_icon_sheet.py            # refuses to overwrite a sheet that is there
    python3 weave/tools/make_icon_sheet.py --force    # overwrites it (your own edits too!)

The sheet has two blocks on the same grid:

    FINAL          each icon as the app loads it now (read from icons/<name>.svg): one filled outline with real holes,
                   in a 24 × 24 cell, in a group named like its file
    CONSTRUCTION   the same icon in its parts, for the stand-ins only: shapes filled, lines as live strokes, cut-outs
                   in white on top. Easier to redraw from; flatten it before it becomes a final icon

The app never reads the sheet: it loads icons/<name>.svg. The sheet is where the icons are drawn.

Since 3 December 2026 the sheet in the repository is Ji's own drawing (two tones, live strokes), and the icon files
are cut FROM it by tools/split_icon_sheet.js. Do not run this script with --force: it would write the sheet over.
"""
import argparse
import json
import re
from pathlib import Path
from xml.sax.saxutils import escape

import make_icons as MI

ICONS_DIR = Path(__file__).resolve().parent.parent / 'icons'
OUT = ICONS_DIR / 'source' / 'weave-icons.svg'

COLS, PITCH_X, PITCH_Y, HEAD = 10, 44, 42, 14          # the grid: cells of 44 × 42, the 24 × 24 icon 10 from the cell's left
MARGIN, GAP, TOP = 20, 40, 62
BLOCK_W = COLS * PITCH_X
GROUPS = ['Shell', 'Every workspace', 'Model', 'Assemble', 'Simulate']
FONT = 'font-family="Arial, Helvetica, sans-serif"'


def group_of(used):
    g = used.split(' · ')[0].lower()
    return 'Shell' if g == 'shell' else 'Every workspace' if g.startswith('every') else 'Model' if g.startswith('model') else 'Assemble' if g == 'assemble' else 'Simulate'


def final_art(name):
    """the inside of icons/<name>.svg, and the factor that brings its viewBox to 24"""
    t = (ICONS_DIR / f'{name}.svg').read_text(encoding='utf-8')
    m = re.search(r'<svg\b[^>]*>(.*)</svg>', t, re.S)
    inner = re.sub(r'<title>.*?</title>|<desc>.*?</desc>|<\?xml.*?\?>|<!--.*?-->', '', m.group(1), flags=re.S).strip()
    vb = re.search(r'viewBox="([^"]+)"', t)
    box = [float(x) for x in re.split(r'[ ,]+', vb.group(1).strip())] if vb else [0, 0, 24, 24]
    return inner, box


def is_stand_in(name, inner):
    d = re.search(r'\bd="([^"]+)"', inner)
    return name in MI.ICONS and bool(d) and inner.count('<path') == 1 and d.group(1) == MI.outline(MI.ICONS[name][2])


def construction(o):
    """the parts of a stand-in, in the order the outline is built from them: (mass − cuts − holes) ∪ lines ∪ dots"""
    w = o.get('w', 2)
    out = []
    if 'm' in o: out.append(f'<path class="mass" fill="#000" fill-rule="evenodd" d="{o["m"]}"/>')
    if 'c' in o: out.append(f'<path class="cut" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="butt" stroke-linejoin="miter" d="{o["c"]}"/>')
    if 'e' in o: out.append(f'<path class="hole" fill="#fff" fill-rule="evenodd" d="{o["e"]}"/>')
    if 'l' in o: out.append(f'<path class="line" fill="none" stroke="#000" stroke-width="{w + 0.4:g}" stroke-linecap="butt" stroke-linejoin="miter" d="{o["l"]}"/>')
    if 'd' in o: out.append(f'<path class="dot" fill="#000" fill-rule="evenodd" d="{o["d"]}"/>')
    return ''.join(out)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--force', action='store_true', help='overwrite the sheet that is there')
    ap.add_argument('--out', type=Path, default=OUT)
    a = ap.parse_args()
    if a.out.exists() and not a.force:
        raise SystemExit(f'{a.out} is there: it may hold drawn icons. Use --force to write over it.')

    listed = json.loads((ICONS_DIR / 'icons.json').read_text(encoding='utf-8'))
    by_group = {g: [x for x in listed if group_of(x['used']) == g] for g in GROUPS}

    cells, y = [], TOP                                                # (name, label, col x, row y) on the block's own grid
    heads = []
    for g in GROUPS:
        heads.append((g, len(by_group[g]), y + 9)); y += HEAD
        for i, x in enumerate(by_group[g]):
            cells.append((x['name'], x['label'], (i % COLS) * PITCH_X + 10, y + (i // COLS) * PITCH_Y + 2))
        y += -(-len(by_group[g]) // COLS) * PITCH_Y
    W, H = MARGIN * 2 + BLOCK_W * 2 + GAP, y + MARGIN
    BX = (MARGIN, MARGIN + BLOCK_W + GAP)                              # left edge of FINAL, of CONSTRUCTION

    guides, finals, cons, labels, redrawn = [], [], [], [], []
    for name, label, cx, cy in cells:
        inner, box = final_art(name)
        s = 24 / box[2] if box[2] else 1
        tf = f'translate({BX[0] + cx} {cy})' + ('' if abs(s - 1) < 1e-9 and not box[0] and not box[1] else f' scale({s:g}) translate({-box[0]:g} {-box[1]:g})')
        finals.append(f'<g id="{name}"><rect id="{name}-cell" x="{BX[0] + cx}" y="{cy}" width="24" height="24" fill="none" stroke="none"/><g transform="{tf}">{inner}</g></g>')
        if is_stand_in(name, inner):
            cons.append(f'<g id="{name}-parts" transform="translate({BX[1] + cx} {cy})">{construction(MI.ICONS[name][2])}</g>')
        else:
            redrawn.append(name)
        for b, bx in enumerate(BX):
            if b == 1 and name in redrawn: continue
            guides.append(f'<rect x="{bx + cx}" y="{cy}" width="24" height="24"/><rect x="{bx + cx + 2}" y="{cy + 2}" width="20" height="20" stroke-dasharray="0.6 0.6"/>')
            labels.append(f'<text x="{bx + cx + 12}" y="{cy + 29.5}" text-anchor="middle">{escape(name)}</text>')

    head = []
    for b, (bx, title, sub) in enumerate(zip(BX, ('FINAL', 'CONSTRUCTION'), (
            'what the app loads: one filled outline per icon, holes are real holes. Each group is named like its file.',
            'the same icons in their parts: live strokes, shapes, cut-outs in white. Redraw here, then flatten into FINAL.'))):
        head.append(f'<text x="{bx}" y="42" font-size="7" font-weight="bold" fill="#111">{title}</text><text x="{bx}" y="50" font-size="3.6" fill="#555">{escape(sub)}</text>')
        for g, n, hy in heads:
            head.append(f'<text x="{bx}" y="{hy}" font-size="4.6" font-weight="bold" fill="#111">{escape(g)}</text><text x="{bx + BLOCK_W}" y="{hy}" font-size="3.6" fill="#888" text-anchor="end">{n}</text>'
                        f'<line x1="{bx}" y1="{hy + 2.5}" x2="{bx + BLOCK_W}" y2="{hy + 2.5}" stroke="#ccc" stroke-width="0.2"/>')

    svg = f'''<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
<title>Weave toolbar icons, editable sheet</title>
<rect id="paper" width="{W}" height="{H}" fill="#fff"/>
<g id="notes" {FONT}>
<text x="{MARGIN}" y="20" font-size="10" font-weight="bold" fill="#111">Weave toolbar icons</text>
<text x="{MARGIN}" y="28" font-size="3.8" fill="#555">One icon per 24 × 24 cell (solid blue frame); keep the drawing inside the dashed 20 × 20. One solid black shape, cut-outs as real holes (compound path), no strokes, no white shapes, no text.</text>
<text x="{MARGIN}" y="33.5" font-size="3.8" fill="#555">The app loads weave/icons/&lt;name&gt;.svg, one file per cell of FINAL, 24 × 24, named like the label under the cell. Lock the layers paper, notes, guides and labels while you draw.</text>
{''.join(head)}
</g>
<g id="guides" fill="none" stroke="#2f94d3" stroke-width="0.15">
{chr(10).join(guides)}
</g>
<g id="labels" {FONT} font-size="3.4" fill="#666">
{chr(10).join(labels)}
</g>
<g id="construction">
{chr(10).join(cons)}
</g>
<g id="final">
{chr(10).join(finals)}
</g>
</svg>
'''
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_text(svg, encoding='utf-8')
    print(f'icon sheet: {len(cells)} icons, {len(cons)} with construction' + (f', redrawn (no construction): {", ".join(redrawn)}' if redrawn else '') + f' · {W} × {H} · {a.out}')


if __name__ == '__main__':
    main()
