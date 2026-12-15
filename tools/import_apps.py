#!/usr/bin/env python3
"""Bring TryTriWeave, WeaveTogether and WeaveSim into weave/ as the three workspaces.

    python3 weave/tools/import_apps.py --assemble ../WeaveTogether --simulate ../weave-sim/web
    python3 weave/tools/import_apps.py --only model          # after a change in web/ of this repository
    python3 weave/tools/import_apps.py … --copy-carriers     # weave/ on its own: Model's example surfaces come along

What it writes (and overwrites): weave/model/, weave/assemble/, weave/simulate/, weave/shared/vendor/ and
weave/sources.json. Nothing else in weave/ is touched: the shell, the icons and the workspace definitions are
written by hand. Read weave/readme.html first.

How an app becomes a workspace. Each app keeps its own page, ids, style sheet and modules; the shell mounts it in a
shadow root, so the three pages cannot collide (39 ids are in two or three of them). The script only changes what
reaches out of that box:

  page    the <body> becomes <ws>/workspace.html (its <script> tags dropped); relative links point into <ws>/
  style   :root / html / body rules become :host rules: the tokens of the theme land on the workspace's own box;
          the app's own phone layout (its @media (max-width: 820px) block) is left out, the shell has its own
  modules document.getElementById / querySelector → the shadow root; document.body → the workspace's body box;
          getComputedStyle(document.documentElement) → the host; window / document listeners → listeners that run
          only while the workspace is in front and see the real target; localStorage → a store of the combined app;
          location.hash / search / href → the workspace's own; the frame loop → one the shell can slow down.
          A few named edits per app follow (PATCHES below), and a last line hands the shell the functions it calls.
  words   Simulate only: the sentences its modules write (readouts, hints, messages) in the words and the length the
          combined app uses (WORDS below; what the page itself says is tidied in workspaces/simulate-text.js).

The script stops with a message when a named edit no longer finds its text, so a change in an app cannot pass
unnoticed.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

WEAVE = Path(__file__).resolve().parent.parent
REPO = WEAVE.parent

# ------------------------------------------------------------------------------------------------ what comes from where
APPS = {
    'model': {
        'name': 'TryTriWeave', 'default': REPO / 'web',
        'copy': ['manifest.json', 'Tri-Weave-Lattice-Equations.html'],
        # the example surfaces (31 MB): read where they are, in web/carriers/ beside weave/, unless --copy-carriers
        'big': 'carriers',
    },
    'assemble': {
        'name': 'WeaveTogether', 'default': None,
        'copy': ['models', 'WeaveTogether-Method.html'],
    },
    'simulate': {
        'name': 'WeaveSim', 'default': None,
        'copy': ['theory.html', 'vendor/katex', 'vendor/rhino3dm'],
        # the examples live beside web/ in weave-sim; only what the page loads comes along
        'examples': ['meshes', 'scenes/*.json', 'calibration/force/*.json', 'calibration/force/*.csv'],
    },
}
VENDOR = ['three.module.min.js', 'OrbitControls.js', 'lines']        # identical in the three apps (r170); lines: WeaveSim only

# ------------------------------------------------------------------------------------------------ modules: general rules
B = r'(?<![\w.$])'                                                   # not a property of something else
RULES = [
    (B + r'getComputedStyle\(\s*document\.documentElement\s*\)', 'getComputedStyle(WS.host)'),
    (B + r'document\.documentElement\b', 'WS.docEl'),
    (B + r'document\.getElementById\(', 'WS.root.getElementById('),
    (B + r'document\.querySelectorAll\(', 'WS.root.querySelectorAll('),
    (B + r'document\.querySelector\(', 'WS.root.querySelector('),
    (B + r'document\.body\b', 'WS.body'),
    (B + r'document\.addEventListener\(', 'WS.onDocument('),
    (B + r'window\.addEventListener\(', 'WS.onWindow('),
    (B + r"window\.matchMedia\(\s*'\(prefers-color-scheme:\s*dark\)'\s*\)", 'WS.darkQuery'),
    (B + r"window\.history\.replaceState\(\s*null\s*,\s*''\s*,\s*", 'WS.setHash('),
    (B + r'location\.hash\b', 'WS.hash'),
    (B + r'location\.search\b', 'WS.search'),
    (B + r'location\.href\b', 'WS.href'),
    (B + r'location\.pathname\b', 'WS.pathname'),
    (B + r'localStorage\b', 'WS.storage'),
    (r'(\broot\s*=\s*)document(\s*\))', r'\1WS.root\2'),
    (B + r'requestAnimationFrame\((loop|frame)\)', r'WS.frame(\1)'),
]
# what may stay: these do not depend on where the page's elements live
DOCUMENT_OK = {'createElement', 'createElementNS', 'createTextNode', 'hidden', 'createDocumentFragment'}

# ------------------------------------------------------------------------------------------------ modules: named edits
# (file, text to find, replacement, how often it must be found: a number, or '+' for one or more)
SIM_DIRECT = """  if (knots?.picking()) { knots.onPick(p, frameAtPick); return; }
  if (A.mode === 'none' && A.ctx === 'laths') {
    let s = null;
    if (p && p.kind === 'lath') s = p.strand; else if (p && p.kind === 'knot') { const f = frameAtPick(p); if (f) s = f[0]; }
    const more = ev.shiftKey || ev.metaKey || ev.ctrlKey;
    if (s === null) { if (!more && A.lathSel.size) { setLathSelection([]); status('lath selection cleared'); } return; }
    const next = new Set(more ? A.lathSel : []); if (A.lathSel.has(s) && (more || A.lathSel.size === 1)) next.delete(s); else next.add(s);
    setLathSelection(next);
    status(`lath ${s} ${next.has(s) ? 'selected' : 'taken off'} · ${next.size} selected · group ${A.scene.strandGroup(s)}`);
    return;
  }"""
PATCHES = {
    'model': [
        ('app.js', "fetch('manifest.json')", "fetch(WS.url('manifest.json'))", 1),
        ('app.js', 'Carrier.fromURL(m.file)', "Carrier.fromURL(WS.url('{big}' + m.file))", 1),
    ],
    'assemble': [
        ('app.js', 'fetch(m.file)', 'fetch(WS.url(m.file))', 1),
        # the overlap of a joint: up to 10 knots (Ji, 15 Dec; the planner stopped at 6). The panel's limit is the same number:
        # workspaces/disc-adapters.js · MAX_KNOTS
        ('planner.js', 'Math.min(6, opts.overlap | 0)', 'Math.min(10, opts.overlap | 0)', 1),
        ('guests.js', 'Math.min(6, opts.overlap | 0)', 'Math.min(10, opts.overlap | 0)', 2),
        # selecting in the view (shell/select.js): Shift-click on a cell is still "start here"; on a strip, Shift or
        # Cmd / Ctrl adds the strip to the selection or takes it off
        ('app.js', "if (S.picking || e.shiftKey) {", "if (S.picking || (e.shiftKey && h && h.kind === 'cell')) {", 1),
        ('app.js', "else if (h.kind === 'lath') selectPiece(h.piece);",
         "else if (h.kind === 'lath') { if (e.shiftKey || e.metaKey || e.ctrlKey) { const cur = new Set(S.selSet && S.selSet.length ? S.selSet : S.selPiece >= 0 ? [S.selPiece] : []); if (cur.has(h.piece)) cur.delete(h.piece); else cur.add(h.piece); setLengthSel([...cur]); } else selectPiece(h.piece); }", 1),
        # the pattern cards in the style of the shell (workspaces/assemble.js · CARD, Ji's drawing of 5 Dec): the picture
        # turned, without ground and frame, the ends of the strips drawn; the card in use is painted again when it changes
        ('patterns.js', "  ctx.save(); hexPath(); ctx.fillStyle = colours.ground; ctx.fill(); ctx.clip();",
         "  ctx.save(); if (colours.turn) { ctx.translate(cx, cy); ctx.rotate(colours.turn); ctx.translate(-cx, -cy); } hexPath(); if (colours.ground) { ctx.fillStyle = colours.ground; ctx.fill(); } ctx.clip();", 1),
        ('patterns.js', "line: variant === 'ring' ? 0.6 : 0.8 };", "line: colours.line || (variant === 'ring' ? 0.6 : 0.8) };", 1),
        ('patterns.js', "  ctx.restore();\n  hexPath(); ctx.strokeStyle = colours.frame; ctx.lineWidth = 1; ctx.stroke();",
         "  if (colours.ends) { ctx.globalCompositeOperation = 'source-atop'; hexPath(); ctx.strokeStyle = colours.edge; ctx.lineWidth = 2 * o.line; ctx.stroke(); }   // where a strip is cut by the hexagon: its end\n  ctx.restore();\n  if (colours.frame) { hexPath(); ctx.strokeStyle = colours.frame; ctx.lineWidth = 1; ctx.stroke(); }", 1),
        ('app.js', "try { paintCard(ctx, card.dataset.pat, cv.dataset.v, size, colours); }",
         "try { paintCard(ctx, card.dataset.pat, cv.dataset.v, size, WS.cardStyle ? { ...colours, ...WS.cardStyle(card.dataset.pat, card.getAttribute('aria-checked') === 'true', dark) } : colours); }", 1),
        ('app.js', "for (const b of grid.children) b.setAttribute('aria-checked', String(b.dataset.pat === S.pattern));",
         "for (const b of grid.children) b.setAttribute('aria-checked', String(b.dataset.pat === S.pattern));\n  if (WS.cardStyle && grid.dataset.cur !== S.pattern) { grid.dataset.cur = S.pattern; requestAnimationFrame(drawPatternCards); }", 1),
    ],
    'simulate': [
        ('app.js', "'../examples/", "'examples/", '+'),
        ('calib_ui.js', "'../examples/", "'examples/", '+'),
        ('app.js', 'initSidebarFit({', 'WS.noop({', 1),             # the shell lays the panels out
        # the key "lath families (strands)" on the view is left out when the shell says so (Ji, 6 Dec)
        ('display_ui.js', "if (sel === 'family' && topo) {", "if (sel === 'family' && topo && !WS.noFamilyKey) {", 1),
        # selecting in the view (shell/select.js): with the Material group in front (A.ctx, set by the shell) a click
        # takes a lath without "Select laths…" first; Cmd / Ctrl adds like Shift
        ('app.js', "  if (knots?.picking()) { knots.onPick(p, frameAtPick); return; }", SIM_DIRECT, 1),
        ('app.js', "if (!f) { if (!ev.shiftKey) select([]); return; }", "if (!f) { if (!ev.shiftKey && !ev.metaKey && !ev.ctrlKey) select([]); return; }", 1),
        ('app.js', "select([f], ev.shiftKey);", "select([f], ev.shiftKey || ev.metaKey || ev.ctrlKey);", 1),
    ],
}
# ------------------------------------------------------------------------------------------------ the words of Simulate
# What the modules of WeaveSim write while the app runs: readouts, the hint on the view, messages, empty charts. The
# page itself is tidied when it is mounted (workspaces/simulate-text.js, which has the seven rules); these are the
# sentences that are made in the modules. The number is the rule: 4 a readout is a result (nothing to report, nothing
# shown), 5 an instruction stands where the action happens, 6 the project's words (knot, not crossing; a pointer names a
# place of this app), 7 say it once. Same form as PATCHES.
WORDS = [
    # 5 · the three lines "select in the view: click a lath next to a crossing …" in Loads and in Anchors: gone; with a selection, its size
    ('app.js', "`selection: ${n} frame(s) · last (${last[0]}, ${last[1]}) ${A.topo.isOver(last[0], last[1]) ? 'over' : 'under'}` : 'select in the view: click a lath next to a crossing (its own frame), shift-click adds / removes, Esc clears'",
     "`${n} selected · last (${last[0]}, ${last[1]}) ${A.topo.isOver(last[0], last[1]) ? 'over' : 'under'}` : ''", 1),
    # 5 · the empty selection of the lath groups says what to do next
    ('app.js', "parts.join(' · ') || 'no laths or pieces selected'", "parts.join(' · ') || 'click laths in the view'", 1),
    # 7, 4 · Weave: strands and knots are in the play bar; the line says what was flipped and what cannot alternate, or nothing
    ('app.js', "$('ro-weave').textContent = `${t.nStrands} strands · ${t.nKnots} knots · ${t.familyCount} families\\nparity conflicts ${t.parityConflicts} · flips ${A.scene.weave.flip_knots.length}`;",
     "{ const nf = A.scene.weave.flip_knots.length, nc = t.parityConflicts; $('ro-weave').innerHTML = [nf ? `${nf} flipped` : '', nc ? `<span class=\"warn\">${nc} parity conflict${nc === 1 ? '' : 's'}</span>` : ''].filter(Boolean).join(' · '); }", 1),
    # 7 · Model option: the scale is the field above, the sites are on the lattice chip
    ('app.js', "`${A.sceneName} · mesh ${A.meshName} (scale ${sc.mesh.scale}) · ${A.mesh.nV} vertices, ${A.mesh.nF} faces`", "`scene ${A.sceneName} · ${A.meshName}`", 1),
    # 7 · the ground before the next run: Z and μ are the two fields beside it
    ('app.js', "`ground at Z ${fmt(+fl.z, 4)} ${u.length} · μ ${fmt(+fl.mu, 3)} — acts from the next Run / Step`", "'acts from the next run'", 1),
    # 5, 6 · the hint on the view while a tool is armed: what to click, how to end
    ('app.js', "'FLIP — click a lath at a crossing to swap over / under (Esc leaves)'", "'Flip: click a lath at a knot · Esc ends'", 1),
    ('app.js', "'PROBE — click the lath at the probe crossing (Esc leaves)'", "'Probe: click the lath the probe presses on · Esc ends'", 1),
    ('app.js', "'LATHS — click laths to add / remove them, then Assign (3 Units & material) · Esc leaves'", "'Laths: click to add or remove, then Assign · Esc ends'", 1),
    ('app.js', "'PIECES — click pieces between the joints to add / remove them, then Assign (3 Units & material) · Esc leaves'", "'Pieces: click to add or remove, then Assign · Esc ends'", 1),
    ('knot_ui.js', "`KNOTS — click crossings to follow them (up to ${MAX_KNOTS}), click again to remove · Esc leaves`", "`Follow: click knots, up to ${MAX_KNOTS}; click again to remove · Esc ends`", 1),
    ('calib_ui.js', "'TEST — click the lath at the probe crossing (Esc leaves)'", "'Test: click the lath the probe presses on · Esc ends'", 1),
    # 6 · a message points to a place of this app
    ('app.js', "'select laths or pieces first: Select laths… / Select pieces… and click them in the view'", "'select laths or pieces first: click them in the view'", 1),
    ('app.js', "'no joints yet — run the discretisation first (Monitor › Discretisation › Run), then pick pieces'", "'no joints yet: set them in Joints, then pick pieces'", 1),
    ('app.js', "status('select frames first', 'warn')", "status('select first: click a lath beside a knot', 'warn')", 2),
    ('display_ui.js', "'no joints yet — Monitor › Discretisation › Run'", "'no joints yet: set them in Joints'", 1),
    ('knot_ui.js', "'select frames first (click laths next to crossings), or use Pick knots'", "'select first (click a lath beside a knot), or use Pick knots'", 1),
    ('knot_ui.js', "'no probe — pick one in 9 UTM test'", "'no probe: pick one in Test'", 1),
    ('knot_ui.js', "`not computed — switch on the ${chn.off} (4 Contact)`", "`not computed: switch on the ${chn.off} in Contact`", 1),
    ('monitor_ui.js', "'no UTM curve or probe yet — 9 UTM test'", "'no UTM curve or probe yet: set them in Test'", 1),
    ('calib_ui.js', "'section 9: pick a probe (and load its csv) first'", "'pick a probe and open its csv in Test first'", 1),
    ('calib_ui.js', 'title="the probe and UTM curve of section 9 as a new test">+ from 9 UTM<', 'title="the probe and the curve of the UTM test as a new test">+ from UTM test<', 1),
    ('calib_ui.js', "`calibration example not reachable (${e.message}) — serve the WeaveSim folder with web/serve.py`", "`calibration example not reachable (${e.message})`", 1),
    ('protocol_ui.js', "' (crossings locked)' : ''} — add the load, then Run; Results › delta measures from here`", "' (knots locked)' : ''} — add the load, then Run; delta in Display measures from here`", 1),
    # 4, 5 · an empty chart or list: a few words, the button beside it is the instruction
    ('knot_ui.js', "'No crossings followed — Pick knots, then click crossings in the view.'", "'no knots followed yet'", 1),
    ('knot_ui.js', "empty('Pick knots, then click crossings in the view')", "empty('pick knots to follow')", 1),
    ('monitor_ui.js', "'no check yet — Check now (or tick after every run)'", "'no check yet'", 1),
    ('calib_ui.js', '>no calibration — open calib.json (+ scene, mesh, csv), the force example, or start from the current scene</div>', '>no calibration yet</div>', 1),
    # 6 · knot, not crossing, in what the modules write; the names of the code in plain words
    ('app.js', "html.push(`<b>crossing ${e}</b>", "html.push(`<b>knot ${e}</b>", 1),
    ('app.js', "['lock', 'lock crossings', 'bool']", "['lock', 'lock knots', 'bool']", 1),
    ('calib_ui.js', "['lock', 'lock crossings', 'bool']", "['lock', 'lock knots', 'bool']", 1),
    ('calib_ui.js', '>+ test at a crossing…<', '>+ test at a knot…<', 1),
    ('calib_ui.js', "add tests (a crossing + axis + UTM csv)", "add tests (a knot + axis + UTM csv)", 1),
    ('knot_ui.js', "`up to ${MAX_KNOTS} crossings can be followed — remove one first`", "`up to ${MAX_KNOTS} knots can be followed: remove one first`", 1),
    ('knot_ui.js', "'no crossings in this model'", "'no knots in this model'", 1),
    ('knot_ui.js', "chip.title = `crossing ${k.edge}:", "chip.title = `knot ${k.edge}:", 1),
    ('knot_ui.js', "`stop following crossing ${k.edge}`", "`stop following knot ${k.edge}`", 1),
    ('knot_ui.js', "'Lath stress σ at the crossing'", "'Lath stress σ at the knot'", 1),
    ('knot_ui.js', "disp: '|u| of the crossing'", "disp: '|u| of the knot'", 1),
    ('display_ui.js', "title = 'at the nearest crossing'", "title = 'at the nearest knot'", 1),
    ('display_ui.js', "theta: 'crossing angle θ'", "theta: 'knot angle θ'", 1),
    ('diagrams.js', "crossings in contact`", "knots in contact`", 1),
    ('protocol_ui.js', "status('no crossings to lock', 'warn')", "status('no knots to lock', 'warn')", 1),
    ('protocol_ui.js', "'crossings locked at their sliding positions (fastened)' : 'crossings free to slide'", "'knots locked at their sliding positions (fastened)' : 'knots free to slide'", 1),
    ('scene.js', "  return s.type;\n}\nexport const fixLabel", "  return ({ all_start: 'strand starts', all_end: 'strand ends' })[s.type] || s.type;\n}\nexport const fixLabel", 1),
]
PATCHES['simulate'] += WORDS
# the last line of each app.js: what the shell (weave/workspaces/*.js) calls
HOOKS = {
    'model': "WS.app = { S, view, api: S.api, openFile, exportLattice, setCarrier, setStatus, loadCarrierByName, setTheme, syncRun, unfreeze, freezeNow, setCentre, nearestCarrierVertex, selectLath, selectVertex, clearSelection, lockedHint };",
    'assemble': "WS.app = { S, get view() { return view; }, get history() { return history; }, parseMesh, setLattice, loadCase, replan, planBase, runPlan, setScale, status, saveSettings: () => saveSettings(), exportPlan, exportTapes, patternExport, MODELS, SYNTHETIC, pickCell, toggleCentre, markAt, setMarkShow, setLengthSel, selectPiece, clearLengthSel, PATTERNS, get charts() { return charts; } };",
    'simulate': "WS.app = { A, get view() { return view; }, Scene, setScene, readFileList, loadExample, status, startRun, stopRun, export3dm, EXAMPLES, select, boxSelect, mergeSelection, setLathSelection, setPieceSelection, setMode, refreshOverlays, updateUtmReadout, rebuildTopology, updateWeaveReadout, fsplit, updateSummaries, get disc() { return disc; }, get display() { return display; } };",
}


def fail(msg):
    sys.exit(f'import_apps: {msg}')


def patch_js(text, ws, name, big=''):
    notes = []
    for pat, rep in RULES:
        text = re.sub(pat, rep, text)
    for fname, find, rep, count in PATCHES[ws]:
        if fname != name:
            continue
        n = text.count(find)
        if (count == '+' and n < 1) or (count != '+' and n != count):
            fail(f'{ws}/js/{name}: expected {count} × {find!r}, found {n}. The app changed here: look at PATCHES in {Path(__file__).name}.')
        text = text.replace(find, rep.replace('{big}', big))
    if name == 'app.js':
        text = text.rstrip('\n') + '\n' + HOOKS[ws] + '\n'
    for m in re.finditer(B + r'document\.(\w+)', text):
        if m.group(1) not in DOCUMENT_OK:
            notes.append(f'{ws}/js/{name}: document.{m.group(1)} is left as it is — check that it does not need the workspace root')
    if re.search(r'\bWS\.', text):
        text = "import { WS } from '../ws.js';\n" + text
    return text, notes


# ------------------------------------------------------------------------------------------------ style: :root → :host
def _skip_string(s, i):
    q = s[i]; i += 1
    while i < len(s) and s[i] != q:
        i += 2 if s[i] == '\\' else 1
    return i


def _find(s, i, chars):
    while i < len(s):
        c = s[i]
        if c in '"\'':
            i = _skip_string(s, i)
        elif s.startswith('/*', i):
            j = s.find('*/', i + 2); i = len(s) if j < 0 else j + 1
        elif c in chars:
            return i
        i += 1
    return -1


def _close(s, i):                                                    # s[i] == '{' → the index of its '}'
    depth = 0
    while i < len(s):
        c = s[i]
        if c in '"\'':
            i = _skip_string(s, i)
        elif s.startswith('/*', i):
            j = s.find('*/', i + 2); i = len(s) if j < 0 else j + 1
        elif c == '{':
            depth += 1
        elif c == '}':
            depth -= 1
            if depth == 0:
                return i
        i += 1
    return len(s) - 1


COMPOUND = r'((?:\[[^\]]*\]|:[\w-]+\((?:[^()]|\([^()]*\))*\)|:[\w-]+|\.[\w-]+)*)'


def _host_selector(sel):
    parts, depth, cur = [], 0, ''
    for ch in sel:                                                   # split the list at top-level commas
        if ch == '(':
            depth += 1
        elif ch == ')':
            depth -= 1
        if ch == ',' and depth == 0:
            parts.append(cur); cur = ''
        else:
            cur += ch
    parts.append(cur)
    out = []
    for p in parts:
        lead = p[:len(p) - len(p.lstrip())]; body = p.strip()
        m = re.match(r'(?::root|html|body)(?![\w-])' + COMPOUND + r'(.*)$', body, re.S)
        if m:
            comp, rest = m.group(1), m.group(2)
            body = (f':host({comp})' if comp else ':host') + rest
        out.append(lead + body)
    return ','.join(out)


def host_css(css, dropped):
    res, pos = [], 0
    while pos < len(css):
        m = re.compile(r'(?:\s|/\*.*?\*/)*', re.S).match(css, pos)
        res.append(m.group(0)); pos = m.end()
        if pos >= len(css):
            break
        j = _find(css, pos, '{;')
        if j < 0:
            res.append(css[pos:]); break
        if css[j] == ';':
            res.append(css[pos:j + 1]); pos = j + 1; continue
        prelude, k = css[pos:j], _close(css, j)
        body = css[j + 1:k]
        if prelude.lstrip().startswith('@'):
            narrow = re.match(r'\s*@media\s*\(\s*max-width:\s*(\d+)px\s*\)\s*$', prelude)
            if narrow and int(narrow.group(1)) <= 900 and '#app' in body:
                # the app's own phone layout (one column, the sidebars under the view): the shell lays a small screen
                # out itself (sheets, a rail along the bottom edge), so this block does not come along
                dropped.append(prelude.strip()); pos = k + 1; continue
            if re.match(r'\s*@(media|supports|layer|container)\b', prelude):
                body = host_css(body, dropped)
            res.append(prelude + '{' + body + '}')
        else:
            res.append(_host_selector(prelude) + '{' + body + '}')
        pos = k + 1
    return ''.join(res)


# ------------------------------------------------------------------------------------------------ page
def page_fragment(html, ws):
    m = re.search(r'<body[^>]*>(.*)</body>', html, re.S)
    if not m:
        fail(f'{ws}: no <body> in index.html')
    body = re.sub(r'<script\b.*?</script>\s*', '', m.group(1), flags=re.S)

    def link(mm):
        attr, url = mm.group(1), mm.group(2)
        if re.match(r'([a-z][a-z0-9+.-]*:|#|/)', url, re.I):
            return mm.group(0)
        return f'{attr}="{ws}/{url}"'
    body = re.sub(r'(?<=\s)(href|src)="([^"]*)"', link, body)
    return body.strip() + '\n'


def git_info(path):
    def run(*a):
        try:
            return subprocess.run(['git', '-C', str(path), *a], capture_output=True, text=True, check=True).stdout.strip()
        except Exception:
            return ''
    return {'commit': run('rev-parse', '--short', 'HEAD'), 'date': run('log', '-1', '--format=%cs'), 'subject': run('log', '-1', '--format=%s'),
            'remote': re.sub(r'\.git$', '', run('remote', 'get-url', 'origin'))}


def copy_into(src, dst):
    if src.is_dir():
        shutil.copytree(src, dst, dirs_exist_ok=True)
    else:
        dst.parent.mkdir(parents=True, exist_ok=True); shutil.copy2(src, dst)


def import_app(ws, src, copy_big=False):
    spec, out, notes = APPS[ws], WEAVE / ws, []
    big = ''                                                         # where the big folder is read from, seen from weave/<ws>/
    if spec.get('big') and not copy_big:
        big = os.path.relpath(src, out).replace(os.sep, '/') + '/'
    if not (src / 'index.html').is_file() or not (src / 'js' / 'app.js').is_file():
        fail(f'{ws}: {src} does not look like {spec["name"]} (index.html and js/app.js expected)')
    if ws == 'assemble' and 'export function givenStrands' not in (src / 'js' / 'planner.js').read_text(encoding='utf-8'):
        # the shared joints (shared/discretisation.js, workspaces/disc-adapters.js) need a planner that takes pieces from outside
        fail(f'assemble: the planner in {src} does not take joints from outside yet. Run there:  git am {(WEAVE / "tools" / "patches" / "weavetogether-given-joints.patch")}')
    if out.exists():
        shutil.rmtree(out)
    (out / 'js').mkdir(parents=True)
    (out / 'workspace.html').write_text(page_fragment((src / 'index.html').read_text(encoding='utf-8'), ws), encoding='utf-8')
    dropped = []
    (out / 'style.css').write_text(host_css((src / 'style.css').read_text(encoding='utf-8'), dropped), encoding='utf-8')
    if len(dropped) != 1:
        fail(f'{ws}/style.css: expected one phone-layout block (@media (max-width: …) with #app rules) to leave out, found {len(dropped)}: {dropped}. '
             f'Look at host_css in {Path(__file__).name} and at the small-screen rules in shell/workspace.css.')
    for f in sorted((src / 'js').glob('*.js')):
        text, n = patch_js(f.read_text(encoding='utf-8'), ws, f.name, big)
        (out / 'js' / f.name).write_text(text, encoding='utf-8'); notes += n
    (out / 'ws.js').write_text(
        f"// written by tools/import_apps.py — the handle the modules of this workspace reach the page through (shell/ws.js)\n"
        f"import {{ workspace }} from '../shell/ws.js';\nexport const WS = workspace('{ws}');\n", encoding='utf-8')
    for rel in spec['copy'] + ([spec['big']] if spec.get('big') and copy_big else []):
        if not (src / rel).exists():
            fail(f'{ws}: {src / rel} is missing')
        copy_into(src / rel, out / rel)
    for pat in spec.get('examples', []):
        base = src.parent / 'examples'
        hits = [base / pat] if (base / pat).is_dir() else sorted(base.glob(pat))
        if not hits:
            fail(f'{ws}: nothing matches {base / pat}')
        for h in hits:
            if h.name.endswith('.3dm.json'):
                continue                                             # a Rhino export of a scene, not a scene
            copy_into(h, out / 'examples' / h.relative_to(base))
    # the pages that open in a tab of their own link back to "index.html": that is the combined app now
    for doc in out.glob('*.html'):
        if doc.name == 'workspace.html':
            continue
        t = doc.read_text(encoding='utf-8')
        t2 = re.sub(r'href="index\.html(#[^"]*)?"', f'href="../#{ws}"', t).replace('href="README.html"', f'href="{spec.get("readme", "../readme.html")}"')
        if t2 != t:
            doc.write_text(t2, encoding='utf-8')
    n_js = len(list((out / 'js').glob('*.js')))
    print(f'  {ws:9} ← {src}   {n_js} modules' + (f'   ({spec["big"]}/ read from {big}{spec["big"]}/)' if big else ''))
    return {'app': spec['name'], **git_info(src)}, notes


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--model', type=Path, default=APPS['model']['default'], help='TryTriWeave: its web/ folder (default: web/ of this repository)')
    ap.add_argument('--assemble', type=Path, help='WeaveTogether: the folder with its index.html')
    ap.add_argument('--simulate', type=Path, help='WeaveSim: its web/ folder')
    ap.add_argument('--only', choices=list(APPS), action='append', help='import this workspace only (may be given more than once)')
    ap.add_argument('--copy-carriers', action='store_true', help="copy Model's example surfaces (31 MB) into weave/model/carriers/ instead of reading them from web/carriers/: for a weave/ folder that has to stand on its own, outside this repository")
    a = ap.parse_args()
    todo = a.only or list(APPS)
    src = {'model': a.model, 'assemble': a.assemble, 'simulate': a.simulate}
    sources_file = WEAVE / 'sources.json'
    sources = json.loads(sources_file.read_text()) if sources_file.exists() else {}
    all_notes = []
    print('weave: importing')
    for ws in todo:
        if src[ws] is None:
            fail(f'--{ws} <folder> is needed (or --only without {ws})')
        info, notes = import_app(ws, src[ws].resolve(), a.copy_carriers)
        sources[ws] = info; all_notes += notes
    if 'model' in todo:                                              # the service worker that isolates the page on GitHub Pages (Model's solver threads)
        copy_into(src['model'].resolve() / 'coi-sw.js', WEAVE / 'coi-sw.js')
    if 'simulate' in todo:                                           # the vendor files every workspace shares
        v = src['simulate'].resolve() / 'vendor'
        for rel in VENDOR:
            copy_into(v / rel, WEAVE / 'shared' / 'vendor' / rel)
    sources_file.write_text(json.dumps(sources, indent=1) + '\n')
    for n in all_notes:
        print('  note:', n)
    print('done. Open weave/ through a web server (python3 weave/serve.py).')


if __name__ == '__main__':
    main()
