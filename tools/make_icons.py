#!/usr/bin/env python3
"""Write the first set of toolbar icons into weave/icons/, one SVG file per icon, in the Solid style.

    pip install picosvg        # once (brings skia-pathops)
    python3 weave/tools/make_icons.py            # writes every icon that is not there yet
    python3 weave/tools/make_icons.py --force    # also overwrites the ones that are there (your own designs too!)

These are stand-ins until the designed icons arrive: the app never runs this script, it only loads the files. Each
drawing is the one of the icon drafts (workspace-plan/icon-styles.html, 27 Nov 2026) in its layers

    m  mass: closed shapes, filled            c  cut: a line taken out of the mass (1.6 wide)
    e  hole: a shape taken out of the mass    l  line beside the mass (2.4 wide, or w + 0.4)
    d  dot or arrowhead, filled

flattened here into ONE filled outline with real holes, on the 24 × 24 grid. The script also writes icons/icons.json:
the list of names, labels and places of use that the icon sheet (icons/index.html) and the readme show.
"""
import argparse
import json
from pathlib import Path

from picosvg.svg_pathops import difference, stroke, union
from picosvg.svg_types import SVGPath

OUT = Path(__file__).resolve().parent.parent / 'icons'


def C(x, y, r):
    return f'M{x - r} {y}a{r} {r} 0 1 0 {2 * r} 0a{r} {r} 0 1 0 {-2 * r} 0z'


def HEXAGON(x, y, r):                                               # pointy top, the lattice's own angles
    h = r * 0.8660254
    return f'M{x} {y - r}l{h} {r / 2}v{r}l{-h} {r / 2}l{-h} {-r / 2}v{-r}z'


HEX = 'M12 2l8.660 5v10L12 22l-8.660-5V7z'

# name: (label, where it is used, drawing)
ICONS = {
    # ---- shell
    'model': ('Model', 'shell · workspace', dict(m='M12 3L22 20.500H2z', c='M7 11.750h10L12 20.500z')),
    'assemble': ('Assemble', 'shell · workspace', dict(l='M2 8h20M4.500 21L14 4.500M19.500 21L10 4.500', w=3)),
    'simulate': ('Simulate', 'shell · workspace', dict(m='M2 11h20v3H2z', d='M6 14l3.500 6h-7zM18 14l3.500 6h-7zM8.500 5h7L12 10z', l='M12 1.500V6')),
    'lattice': ('Lattice', 'shell · the shared lattice', dict(l='M12 3.500L2.500 20h19zM7.250 11.750h9.500L12 20z', w=1.4)),
    'open': ('Open', 'every workspace · first group', dict(m='M2 4h7l2 3h11v13H2z', c='M2 10h20')),
    'examples': ('Examples', 'every workspace · first group', dict(m='M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z')),
    'export': ('Export', 'every workspace · last group', dict(m='M3 14h4v4h10v-4h4v8H3z', l='M12 15V7', d='M7 8l5-6 5 6z')),
    'display': ('Display', 'shell · top bar', dict(m='M1 12C5 4.500 19 4.500 23 12C19 19.500 5 19.500 1 12z', e=C(12, 12, 3.5))),
    'undo': ('Undo', 'Model · Edit', dict(l='M8 9h7.500a5 5 0 0 1 0 10H9', d='M9 3.500v11L3 9z')),
    'setup': ('Setup', 'shell · top bar (panel)', dict(l='M3 7h18M3 17h18', d=C(15, 7, 3.2) + C(9, 17, 3.2))),
    'monitor': ('Monitor', 'shell · top bar (panel)', dict(l='M3 3v18h18M6.500 16l4-5 4 3 5.500-8')),
    'theme': ('Light / dark', 'shell · top bar', dict(l=C(12, 12, 9), d='M12 3a9 9 0 0 1 0 18z')),
    'info': ('About', 'shell · help and theory links', dict(m=C(12, 12, 10), e=C(12, 7.2, 1.6) + 'M10.700 10.400h2.600V18h-2.600z')),
    'more': ('Panel menu', 'shell · panel head', dict(d=C(5, 12, 2.1) + C(12, 12, 2.1) + C(19, 12, 2.1))),
    'close': ('Close', 'shell · panels and sheets', dict(l='M5 5l14 14M19 5L5 19')),
    'chevron': ('Collapse', 'shell · panel head (turned for expand)', dict(l='M5 15.500l7-7 7 7')),
    'grip': ('Move', 'shell · panel head', dict(d=''.join(C(x, y, 1.6) for y in (6, 12, 18) for x in (9, 15)))),
    'dock-left': ('Left', 'shell · panel menu', dict(l='M3 4.500h18v15H3z', d='M3 4.500h7v15H3z', w=1.6)),
    'dock-right': ('Right', 'shell · panel menu', dict(l='M3 4.500h18v15H3z', d='M14 4.500h7v15h-7z', w=1.6)),
    'float': ('Floating', 'shell · panel menu', dict(l='M3 3.500h12v10H3z', d='M9 9.500h12v11H9z', w=1.6)),
    'height': ('Reset height', 'shell · panel menu', dict(l='M12 8v8M4 2.500h16M4 21.500h16', d='M7.500 9.500l4.500-5 4.500 5zM7.500 14.500l4.500 5 4.500-5z', w=1.6)),
    # ---- Model
    'surface': ('Surface', 'Model · group', dict(m='M2 17C6 5 18 5 22 17v4.500C18 12 6 12 2 21.500z')),
    'edge-a': ('Edge a', 'Model · Density', dict(l='M5 19L19 5', d=C(5, 19, 3) + C(19, 5, 3))),
    'sites': ('Sites', 'Model · Density', dict(d=C(12, 12, 2.2) + C(12, 4, 2.2) + C(12, 20, 2.2) + C(5.07, 8, 2.2) + C(18.93, 8, 2.2) + C(5.07, 16, 2.2) + C(18.93, 16, 2.2))),
    'uniform-field': ('Uniform field', 'Model · Singularity', dict(l='M2 16L9 4M8.500 21L19.500 2M16 20l6-10.400')),
    'from-curvature': ('From curvature', 'Model · Singularity', dict(l='M2 19C6 3 18 3 22 19', d=C(12, 7, 3))),
    'manual-centre': ('Manual centre', 'Model · Singularity; Assemble · Pattern', dict(l=C(12, 12, 9), d=C(12, 12, 3.5))),
    'run': ('Run', 'Model and Simulate · run pill, Grow; Assemble · play', dict(m='M6 3l15 9-15 9z')),
    'pause': ('Pause', 'Model and Simulate · run pill', dict(m='M5 3h5v18H5zM14 3h5v18h-5z')),
    're-seed': ('Re-seed / Reset', 'Model · Grow; Simulate · run pill', dict(l='M19.500 12a7.500 7.500 0 1 1-3-6', d='M21 1.500V10h-8.500z')),
    'formation': ('Formation', 'Model · group', dict(d=HEXAGON(12, 6.5, 4.2) + HEXAGON(6.4, 16.2, 4.2) + HEXAGON(17.6, 16.2, 4.2))),
    'heal': ('Heal', 'Model · Edit', dict(m='M9 3h6v6h6v6h-6v6H9v-6H3V9h6z')),
    'freeze': ('Freeze', 'Model · Edit', dict(l='M12 2v20M3.340 7l17.320 10M3.340 17L20.660 7')),
    'smooth': ('Smooth', 'Model · Edit', dict(l='M2 9l3.300-5 3.400 5 3.300-5 3.300 5 3.400-5L22 9M2 19c4-7 6 0 10-2s6 3 10-3')),
    'flip': ('Flip', 'Model · Edit', dict(m='M12 2l8 10-8 10-8-10z', c='M4 12h16')),
    'collapse': ('Collapse', 'Model · Edit', dict(l='M2 12h6M22 12h-6', d='M7 6.500l5.500 5.500L7 17.500zM17 6.500L11.500 12l5.500 5.500z')),
    'split': ('Split', 'Model · Edit', dict(l='M7 12h2M17 12h-2', d=C(12, 12, 2.5) + 'M7.500 6.500L2 12l5.500 5.500zM16.500 6.500L22 12l-5.500 5.500z')),
    'to-rim': ('To rim', 'Model · Edit', dict(m='M19 2h3v20h-3z', l='M2 12h9', d='M10.500 6.500L17 12l-6.500 5.500z')),
    'patch': ('Patch', 'Model · Edit', dict(m=HEX, c='M12 7.500v9M7.500 12h9')),
    # ---- Assemble
    'pattern': ('Pattern', 'Assemble · group', dict(l=HEX + 'M3.340 7l17.320 10M20.660 7L3.340 17M12 2v20')),
    'stock-length': ('Stock length', 'Assemble · Discretise', dict(m='M1 7.500h22v9H1z', c='M5 7.500v4.500M9 7.500v4.500M13 7.500v4.500M17 7.500v4.500')),
    'joints': ('Joints', 'Assemble · Discretise; Simulate · group', dict(m='M1 6.500h14v4.500H1zM9 13h14v4.500H9z')),
    'suggest': ('Suggest', 'Assemble · Discretise; Simulate · Joints', dict(m='M12 2l2.600 7.400L22 12l-7.400 2.600L12 22l-2.600-7.400L2 12l7.400-2.600z')),
    'method': ('Method', 'Assemble · Plan', dict(l='M6 18c0-9 12-3 12-12', d=C(6, 19, 3) + C(18, 5, 3))),
    'weavers': ('Weavers', 'Assemble · Plan', dict(m='M1 21.500c0-5 3-8 7-8s7 3 7 8zM17 13.500c3.500 0 6 2.500 6 8h-6.200c0-3-.800-5.500-2.300-7.300.700-.500 1.500-.700 2.500-.700z', d=C(8, 7, 3.8) + C(17, 8, 3.2))),
    'starts': ('Starts', 'Assemble · Plan', dict(m='M5 3h15l-4 5 4 5H5z', l='M5 2v20', w=2.6)),
    'profile': ('Profile', 'Assemble · group', dict(l=HEX, d='M12 6l5.200 3-1 6.500L11 18l-4.200-4 1-5.500z')),
    'tune': ('Tune', 'Assemble · Profile; Simulate · Test', dict(l=C(12, 12, 9) + 'M12 12l5-5', d=C(12, 12, 2.2))),
    'markers': ('Markers', 'Assemble · Check', dict(m='M2 12V2h10l10 10-10 10z', e=C(7.5, 7.5, 2.2))),
    'lengths': ('Lengths', 'Assemble · Check', dict(m='M3 10h4.500v11H3zM9.750 3h4.500v18h-4.500zM16.500 13H21v8h-4.500z')),
    'previous': ('Previous', 'Assemble · history (spare)', dict(m='M17 3.500L5 12l12 8.500z')),
    'next': ('Next', 'Assemble · history (spare)', dict(m='M7 3.500L19 12 7 20.500z')),
    'step': ('Step', 'Simulate · run pill; Model · +500', dict(m='M4 3.500L15 12 4 20.500zM17 3.500h3.500v17H17z')),
    # ---- Simulate
    'material': ('Material', 'Simulate · group', dict(m='M2 5h20v14H2z', c='M2 10c6-3.500 14 3.500 20 0M2 15c6-3.500 14 3.500 20 0')),
    'section': ('Section', 'Simulate · Material', dict(m='M9 3h8v18H9z', l='M4 3v18M2 3h4M2 21h4', w=1.5)),
    'knots': ('Knots', 'Simulate · Weave, Contact', dict(l='M2 7l20 10M2 17l6.500-3.250M15.500 10.250L22 7', w=3.4)),
    'friction': ('Friction', 'Simulate · Contact', dict(m='M3 6h11v9H3z', l='M1 18h22M16 10.500h3', d='M18.500 7l4.500 3.500-4.500 3.500z')),
    'gravity': ('Gravity', 'Simulate · Loads', dict(l='M12 2v10M3 22h18', w=2.4, d='M6 11h12l-6 8z')),
    'point-load': ('Point load', 'Simulate · Loads', dict(m='M1 17h22v3.500H1z', l='M12 2v7', w=2.4, d='M7 8h10l-5 7z')),
    'support': ('Support', 'Simulate · Supports', dict(m='M12 7l8 12.500H4z', l='M2 22h20', d=C(12, 4.5, 2.5))),
    'ground': ('Ground', 'Simulate · Supports', dict(l='M1 11h22M5.500 11l-3.500 6M11.500 11L8 17M17.500 11L14 17M23 12l-3 5')),
    'solver': ('Solver', 'Simulate · group', dict(m='M6 6h12v12H6z', e='M10 10h4v4h-4z', l='M9.500 2v4M14.500 2v4M9.500 18v4M14.500 18v4M2 9.500h4M2 14.500h4M18 9.500h4M18 14.500h4')),
    'zero': ('Zero', 'Simulate · Solver', dict(l=C(12, 12, 9) + 'M5.640 18.360L18.360 5.640')),
    'pick-knots': ('Pick knots', 'Simulate · Results', dict(l='M2 7l20 10M2 17L22 7', d=C(12, 12, 4.2))),
    'diagram': ('Diagram', 'Simulate · Results', dict(m='M2 19C6 2 18 2 22 19z', c='M8 19V8M12 19V6M16 19V8', l='M1 21h22', w=1.5)),
    'colour-by': ('Colour by', 'Simulate · Results', dict(m='M12 2c5 6 7.500 9.500 7.500 13a7.500 7.500 0 0 1-15 0c0-3.500 2.500-7 7.500-13z', c='M8.500 15a3.500 3.500 0 0 0 3.500 3.500')),
    'probe': ('Test', 'Simulate · group (UTM test, calibration)', dict(m='M6 9h12v4H6z', l='M12 1.500V9M2 21.500c5-7 15-7 20 0', w=2.4)),
}


def cmds(d):
    return SVGPath(d=d).arcs_to_cubics().absolute().expand_shorthand().as_cmd_seq()


def outline(o):
    """the icon as one silhouette: (mass − cuts − holes) ∪ lines ∪ dots"""
    w = o.get('w', 2)
    st = lambda d, width: stroke(cmds(d), 'butt', 'miter', width, 4.0, 0.02)
    parts = []
    if 'm' in o:
        seqs, rules = [cmds(o['m'])], ['evenodd']
        if 'c' in o:
            seqs.append(st(o['c'], 1.6)); rules.append('nonzero')
        if 'e' in o:
            seqs.append(cmds(o['e'])); rules.append('evenodd')
        parts.append(difference(seqs, rules) if len(seqs) > 1 else seqs[0])
    if 'l' in o:
        parts.append(st(o['l'], w + 0.4))
    if 'd' in o:
        parts.append(cmds(o['d']))
    return SVGPath.from_commands(union(parts, ['evenodd'] * len(parts))).round_floats(3).d


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--force', action='store_true', help='overwrite icon files that exist')
    a = ap.parse_args()
    OUT.mkdir(exist_ok=True)
    wrote = kept = 0
    for name, (label, used, o) in ICONS.items():
        f = OUT / f'{name}.svg'
        if f.exists() and not a.force:
            kept += 1; continue
        f.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><title>{label}</title>'
                     f'<path fill="#000" fill-rule="evenodd" d="{outline(o)}"/></svg>\n', encoding='utf-8')
        wrote += 1
    (OUT / 'icons.json').write_text(json.dumps([{'name': n, 'label': l, 'used': u} for n, (l, u, _) in ICONS.items()], indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
    print(f'icons: wrote {wrote}, kept {kept} (use --force to overwrite), list in icons/icons.json')


if __name__ == '__main__':
    main()
