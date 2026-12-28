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
# the strips of a plan that is gone on from, for its planner (PATCHES · assemble · "Woven")
KEPT_CUT = """/** The strips of an earlier plan, kept as they are cut (opts.kept.cuts, one per strand: { offset, reversed, short,
 *  pieces: [[lo, hi, ovTail, ovHead, underTail, underHead, nth]] }): a lath in the weaver's hand is not cut again when the
 *  order changes. What does follow the order is which end of a joint lies beneath: the strip that is there first. */
function cutKept(w, si, knotCell, C) {
  const s = w.strands[si], walk = strandWalk(w, si, C.offset, C.reversed), n = C.pieces.length, t = (q) => knotCell[s.knots[walk.knotAt(q)]];
  const pieces = C.pieces.map(([lo, hi, ovTail, ovHead, underTail, underHead, nth]) => { let born = Infinity; for (let q = lo; q <= hi; q++) born = Math.min(born, t(q)); return { lo, hi, ovTail, ovHead, underTail, underHead, nth, born }; });
  pieces.forEach((P, j) => { for (const tail of [true, false]) {
    if (!(tail ? P.ovTail : P.ovHead)) continue;
    const Q = pieces[(j + (tail ? n - 1 : 1)) % n]; if (Q === P) continue;
    const mine = t(tail ? P.lo : P.hi), its = t(tail ? Q.hi : Q.lo);
    if (mine !== its) P[tail ? 'underTail' : 'underHead'] = mine < its; else if (P.born !== Q.born) P[tail ? 'underTail' : 'underHead'] = P.born < Q.born;
  } });
  return { offset: C.offset, reversed: C.reversed, pieces, short: C.short, walk };
}

"""
PATCHES = {
    'model': [
        ('app.js', "fetch('manifest.json')", "fetch(WS.url('manifest.json'))", 1),
        ('app.js', 'Carrier.fromURL(m.file)', "Carrier.fromURL(WS.url('{big}' + m.file))", 1),
        # Move pair, a tool of Edit (Ji, 24 Dec): the panel is workspaces/model-move-panel.js. The app keeps which tool is on,
        # passes it the clicks and Esc, says when the frozen lattice changed, and does its edit as one step of Undo
        ('app.js', "patch: 'patch: click a site of the rim' };",
         "patch: 'patch: click a site of the rim', pair: 'move pair: accept, or click a 5 or a 7' };", 1),
        ('app.js', "$('ck-smooth-sing').checked = S.smooth.holdSing;\n  renderFrozenReadout();\n}",
         "$('ck-smooth-sing').checked = S.smooth.holdSing;\n  renderFrozenReadout(); S.pair?.sync();\n}", 1),
        ('app.js', "  const F = S.frozen, a = S.a; if (!F) return false;\n",
         "  const F = S.frozen, a = S.a; if (!F) return false;\n  if (tool === 'pair') return !!S.pair?.pick(site, x, y, z);\n", 1),
        ('app.js', "if (e.key === 'Escape') { S.armPick = false;",
         "if (e.key === 'Escape') { if (S.tool === 'pair' && S.pair?.back()) return; S.armPick = false;", 1),
        ('app.js', "S.api = { setTool, editAt, undoEdit,",
         "S.api = { setTool, editAt, edit, undoEdit,", 1),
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
        # "Woven" (Ji, 25 Dec): a cell the weaver wove earlier than the plan has it goes into the History bar there. The
        # order, the storage and the notice are workspaces/assemble-woven.js; the planner takes a plan to go on from
        # (opts.kept): its tour with the cells moved, its strips as they are cut, their names, the directions already woven.
        # A tour entry is a cell, or [cell, knots, strips] for a cell the weaver left half woven, with what is done of it: it comes again later in the tour
        ('planner.js', "/** Everything the viewer and the tutorial need for one weave.\n", KEPT_CUT + "/** Everything the viewer and the tutorial need for one weave.\n", 1),
        ('planner.js', "  const starts = Array.isArray(opts.starts)", "  const kept = opts.kept || null;                                    // a plan to go on from, its cells in the weaver's order (cutKept)\n  const starts = kept ? (kept.starts.length > 1 ? kept.starts : null) : Array.isArray(opts.starts)", 1),
        ('planner.js', "const given = Array.isArray(opts.pieces) ?", "const given = !kept && Array.isArray(opts.pieces) ?", 1),
        ('planner.js', "guard = given ? givenGuard(", "guard = kept ? null : given ? givenGuard(", 1),
        ('planner.js', "starts.length > 1 ? multiTour(w, nbr, starts, guard) : null;", "starts.length > 1 ? (kept ? { ring: kept.ring, owner: kept.owner } : multiTour(w, nbr, starts, guard)) : null;", 1),
        ('planner.js', "  const tour = multi ? multi.order :", "  let part = kept ? kept.tour.map(x => (Array.isArray(x) ? { knots: new Set(x[1]), strips: x[2] } : null)) : [];       // per entry of the tour: what is done of a cell left half woven\n  const tour = kept ? kept.tour.map(x => (Array.isArray(x) ? x[0] : x)) : multi ? multi.order :", 1),
        ('planner.js', "for (const v of list) for (const e of fan[v]) if (knotCell[e] < 0 || cellIdx[v] < knotCell[e]) knotCell[e] = cellIdx[v]; };",
         "list.forEach((v, k) => { for (const e of fan[v]) if (knotCell[e] < 0 && !(part[k] && !part[k].knots.has(e))) knotCell[e] = k; }); };", 1),
        ('planner.js', "  const order = skipEmpty ? tour.filter((v, k) => fan[v].some(e => knotCell[e] === k)) : tour;\n",
         "  const has = tour.map((v, k) => !skipEmpty || fan[v].some(e => knotCell[e] === k) || !!(part[k] && part[k].strips.length)), order = tour.filter((v, k) => has[k]), tourAt = tour.map((v, k) => k).filter(k => has[k]);\n  part = part.filter((x, k) => has[k]);\n  const again = tour.map((v, k) => (kept ? tour.slice(0, k).filter(x => x === v).length : 0)), cellKey = (ci) => `${order[ci]}${again[tourAt[ci]] ? '.' + again[tourAt[ci]] : ''}`;   // names a cell in the keys of its steps: 12, and 12.1 where cell 12 comes again\n", 1),
        ('planner.js', "  const cuts = given ? ", "  const cuts = kept ? w.strands.map((s, si) => cutKept(w, si, knotCell, kept.cuts[si])) : given ? ", 1),
        ('planner.js', "strandRank.forEach((si, r) => { label[si] = r + 1; });", "strandRank.forEach((si, r) => { label[si] = r + 1; }); if (kept) label.set(kept.label);", 1),
        ('planner.js', "born: c.born, underTail: !!c.underTail, underHead: !!c.underHead }))", "born: c.born, underTail: !!c.underTail, underHead: !!c.underHead, nth: c.nth }))", 1),
        ('planner.js', "byBirth.forEach((k, n) => { nth[k] = n; }); }", "byBirth.forEach((k, n) => { nth[k] = n; }); if (kept) pcs.forEach((c, k) => { nth[k] = c.nth; }); }", 1),
        ('planner.js', "strand: si, p: k, q0: p.q0,", "strand: si, p: k, nth: nth[k], q0: p.q0,", 1),
        ('planner.js', "      const P = pieces[pc.strand], other = P.list[Math.max(0, P.pieceOfKnot[pc.knots[zone[0]]])];\n",
         "      const P = pieces[pc.strand], other = P.list[Math.max(0, P.pieceOfKnot[pc.knots[zone[0]]])], end = zone[0] === 0 ? 1 : 0, laid = kept && kept.laid.get(pc.id);   // laid: this strip was threaded with that end joined first (end 2: neither)\n      if (laid && laid.end === end) pc[end ? 'underTail' : 'underHead'] = !!laid.under;\n", 1),
        ('planner.js', "      if (mFirst === mEnd && !jointsFirst.has(pc.id) &&", "      if (laid ? laid.end === end : mFirst === mEnd && !jointsFirst.has(pc.id) &&", 1),
        ('planner.js', "jointsFirst.set(pc.id, [J]);\n", "{ jointsFirst.set(pc.id, [J]); pc.joinFirst = end; }\n", 1),
        ('planner.js', "  const threadDir = (pc, ms, ci) => {\n", "  const threadDir = (pc, ms, ci) => {\n    const was = kept && kept.dirs.get(`${cellKey(ci)}:${pc.id}`); if (was) return was;               // woven already: the way it was threaded\n", 1),
        ('planner.js', "${ci}:${march.id}", "${cellKey(ci)}:${march.id}", 2),             # a direction turned by hand stays with its cell when the order changes
        ('planner.js', "${ci}:${pc.id}", "${cellKey(ci)}:${pc.id}", 2),
        ('planner.js', "    fresh.sort((a, b) => ((ringRank", "    if (part[ci]) for (const id of part[ci].strips) { const pc = pieceList[id]; if (!inHand[id] && !fresh.includes(pc)) fresh.push(pc); }\n    fresh.sort((a, b) => ((ringRank", 1),
        ('planner.js', "    if (steps.length === first) pushStep({ ...base, kind: 'close',", "    if (steps.length === first && part[ci]) { cellSteps.push(first - 1); continue; }\n    if (steps.length === first) pushStep({ ...base, kind: 'close',", 1),
        ('planner.js', "base = { cell: c, cellIdx: ci, ring: ring[c],", "base = { cell: c, cellIdx: ci, at: tourAt[ci], placed: !!kept && kept.placed.has(tourAt[ci]), ring: ring[c],", 1),
        ('planner.js', "last.closes = true; stepOf[c] = last.k; cellSteps.push(last.k);", "if (!part[ci]) { last.closes = true; stepOf[c] = last.k; } cellSteps.push(last.k);", 1),
        ('planner.js', "    strips: given ? 'given'", "    strips: kept ? kept.strips : given ? 'given'", 1),
        ('planner.js', "forced: guard ? guard.forced : 0, twice: cuts && given ?", "forced: kept ? kept.forced : guard ? guard.forced : 0, twice: kept ? kept.twice : cuts && given ?", 1),
        ('algorithms.js', "pieces: base.pieces,", "pieces: base.pieces, kept: base.kept,", 1),
        ('algorithms.js', "  if (picks) best = one('half',", "  if (base.kept) best = one(base.kept.rule, base.kept.start, undefined, base.kept.fromLoop ? base.kept.ring : undefined);   // (the weaver's own order: nothing to choose)\n  else if (picks) best = one('half',", 1),
        ('app.js', "const r = runPlan(w, S.method, base, tuned || {}, S.weights, true), plan = r.plan;", "const r = runPlan(w, S.method, S.woven ? S.woven(base, tuned) : base, tuned || {}, S.weights, true), plan = r.plan;", 1),
        ('app.js', "direction: st.dir, closesCell:", "direction: st.dir, placed: st.placed || undefined, closesCell:", 1),
        ('history.js', "if (st.guest) cls.push('guest');", "if (st.guest) cls.push('guest'); if (st.placed) cls.push('placed');", 1),
        ('history.js', "      return { cls, html: `<span class=\"g1\">", "      if (st.placed) title += ' — woven by you';\n      return { cls, html: `<span class=\"g1\">", 1),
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
        # a file is somebody else's text, and its names reach innerHTML in lists and legends (shell/ws.js · plain)
        ('app.js', 'const f = scenes[0], d = JSON.parse(await f.text());', 'const f = scenes[0], d = WS.plain(JSON.parse(await f.text()));', 1),
        ('calib_ui.js', 'const calib = JSON.parse(await cf.text());', 'const calib = WS.plain(JSON.parse(await cf.text()), true);', 1),
        ('calib_ui.js', 'Scene.fromJSON(JSON.parse(sceneText),', 'Scene.fromJSON(WS.plain(JSON.parse(sceneText)),', 1),
        ('calib_ui.js', 'applySet(JSON.parse(await f.text()));', 'applySet(WS.plain(JSON.parse(await f.text())));', 1),
        ('app.js', "A.sceneName = sc.name || 'scene';", "A.sceneName = WS.plain(sc.name || 'scene');", 1),
        # a mesh that cannot be read leaves the scene that is open as it is
        ('app.js', '  stopRun();\n  A.scene = sc; A.meshBytes = meshBytes;', '  const mesh = Mesh.fromBytes(meshBytes, meshName, sc.mesh.scale); if (!mesh.nF) throw new Error(`${meshName} has no triangles`);\n  stopRun();\n  A.scene = sc; A.meshBytes = meshBytes;', 1),
        ('app.js', '  A.mesh = Mesh.fromBytes(meshBytes, meshName, sc.mesh.scale);\n', '  A.mesh = mesh;\n', 1),
        # locking or freeing the knots ends "converged", like every other edit (this one is not in the goal signature)
        ('protocol_ui.js', '    if (on) m.lockContacts(); else m.unlockContacts();\n', '    if (on) m.lockContacts(); else m.unlockContacts();\n    m.converged = false;\n', 1),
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
# the same words in Assemble and Simulate as in the snowman tutorial (26 Dec 2026): a site and a knot, not a cell and a
# crossing, a support and not an anchor (28 Dec 2026: the panel too; workspaces/simulate-text.js changes the words of the page itself)
PATCHES['assemble'] += [
    ('app.js', '${w.nV} cells · ${w.nE} crossings · ${w.strands.length} strands`;', '${w.nV} sites · ${w.nE} knots · ${w.strands.length} strands`;', 1),
    ('app.js', 'with fewer than ${2 * k + 1} crossings', 'with fewer than ${2 * k + 1} knots', 1),
    ('app.js', 'of its ${n} crossings · loose', 'of its ${n} knots · loose', 1),
    ('app.js', 'cm · ${p.n} crossings${p.short', 'cm · ${p.n} knots${p.short', 1),
    ('history.js', "${st.nNewCross} crossing${st.nNewCross === 1 ? '' : 's'}`; }", "${st.nNewCross} knot${st.nNewCross === 1 ? '' : 's'}`; }", 1),
    ('history.js', "${st.nNewCross} crossing${st.nNewCross === 1 ? '' : 's'} between strips in hand", "${st.nNewCross} knot${st.nNewCross === 1 ? '' : 's'} between laths in hand", 1),
    ('history.js', "p.title = 'play the crossings of this step (⇧space)'", "p.title = 'play the knots of this step (⇧space)'", '+'),
]
PATCHES['simulate'] += [
    ('app.js', 'live update: loads / anchors / material applied', 'live update: loads, supports and material applied', 1),
    ('app.js', '`Add for selection (${n})`', '`Add support (${n})`', 1),
    ('app.js', "${sc.anchors.length} anchor${sc.anchors.length === 1 ? '' : 's'}", "${sc.anchors.length} support${sc.anchors.length === 1 ? '' : 's'}", 1),
    ('app.js', ' · no anchors: the model is free to fall, slide and tip', ' · no support: the model is free to fall, slide and tip', 1),
    ('app.js', 'no anchors — the model is free', 'no support yet: the model is free', 1),
    ('app.js', 'anchors at the strand ends)`', 'supports at the strand ends)`', 1),
    ('app.js', '`anchor added: ${A.selection.length} frame(s)`', "`support added at the selection (${A.selection.length})`", 1),
    ('app.js', ' — no anchors: the model is free to fall, slide and tip as a whole', ' — no support: the model is free to fall, slide and tip as a whole', 1),
    ('app.js', "`box: ${frames.length} frame(s) ${remove ? 'removed' : add ? 'added' : 'selected'} · ${A.selection.length} selected`", "`window: ${frames.length} ${remove ? 'taken off' : add ? 'added' : 'selected'}${remove || add ? ` · ${A.selection.length} selected` : ''}`", 1),
    ('diagrams.js', '(no anchors, nothing on the ground)', '(no support, nothing on the ground)', 1),
    ('diagrams.js', "'reactions: none (no anchors)'", "'reactions: none (no support)'", 1),
    ('export3dm.js', "'WeaveSim::4 supports & loads::anchors', `anchor ${f[0]},${f[1]}`", "'WeaveSim::4 supports & loads::supports', `support ${f[0]},${f[1]}`", 1),
]
# the graphics chip taken away and given back (an iPad, 26 Dec 2026): the solvers of Model and Simulate ask for a new device
# and go on from the last state the page has read (shared/gpu.js; the pictures are painted again by shell/shell.js · repaint)
MODEL_GPU = """/** the device is gone: a new solver, on a new device or on the CPU, takes over the field and the steps the page has read last */
let gpuBack = null, gpuOut = false; const again = repeats();
const gpuWatch = () => { const dev = S.device; dev?.lost.then(() => gpuAgain(dev)); };
const gpuAgain = (dev) => (S.device !== dev || gpuBack ? gpuBack : gpuBack = newDevice(getDevice).then((d) => {
  gpuBack = null; if (d && gpuOut) { d.destroy(); d = null; }
  S.device = d; S.spfAuto = 8; gpuWatch();
  const o = S.solver; if (!o || o.dev !== dev) return;
  newSolver(false, S.solverGhat);
  const n = S.solver, u = o.uHost; if (n.setU) n.setU(u); else n.u = Float64Array.from(u);
  n.steps = o.read; n.snapEvery = o.snapEvery; n.snapshots = o.snapshots.slice(0, 1 + Math.floor(o.read / o.snapEvery)); o.goesOn = null; n.goesOn = o;
}));

function reseedNow() {"""
SIM_GPU = """/** the device is gone: a new one takes over the state the page has read last; without one the CPU solver goes on. A run goes on
 *  by itself (solveChunk), on the CPU solver until the new device is there */
let gpuBack = null, gpuOut = false; const again = repeats();
const gpuWatch = () => { const dev = A.device; dev?.lost.then(() => gpuAgain(dev)); };
const gpuDrop = () => { if (!A.gpu) return; A.gpu = null; if (A.model) A.model.st.iteration = A.model.readAt; };
const gpuAgain = (dev) => {
  if (A.device !== dev || gpuBack) return gpuBack;
  gpuDrop();
  return gpuBack = newDevice(getDevice).then((d) => {
    const was = A.backend; gpuBack = null; if (d && gpuOut) { d.destroy(); d = null; }
    A.device = d; A.gpuAvailable = !!d; gpuWatch();
    if (A.backend === 'webgpu') { gpuDrop(); if (!d) A.backend = 'cpu'; else if (A.model) makeGpu(); }
    if (!d) status('WebGPU is gone: the CPU solver goes on', 'warn');
    qsa('#backend-chips .chip').forEach(c => { c.classList.toggle('on', c.dataset.backend === A.backend); if (c.dataset.backend === 'webgpu') c.disabled = !d; });
    updateBackendReadout(); updateStatus(); if (!d || A.backend !== was) calib?.onBackend();
  });
};
/** a step failed: was it for the device? Then a new one is there now, or the CPU solver */
const gpuFailed = async (dev) => { if (!await deviceGone(dev)) return false; gpuOut ||= again(A.model, A.model.readAt); await gpuAgain(dev); return true; };
const waitIdle ="""
PATCHES['model'] += [
    ('app.js', "import { GpuSolver, getDevice } from './solver_gpu.js';\n", "import { GpuSolver, getDevice } from './solver_gpu.js';\nimport { deviceGone, newDevice, repeats } from '../../shared/gpu.js';\n", 1),
    ('app.js', "has('cpu') ? null : await getDevice();", "has('cpu') ? null : await getDevice(); gpuWatch();", 1),
    ('app.js', "function reseedNow() {", MODEL_GPU, 1),
    ('app.js', "// the solver was replaced under this step (new carrier, new seed): carry on with the new one\n",
     "// the solver was replaced under this step (new carrier, new seed): carry on with the new one\n        if (await deviceGone(s.dev)) { gpuOut ||= again(S.carrier, s.read); await gpuAgain(s.dev); if (s !== S.solver) continue; }\n", 1),
    # healing that fails on the way (the device went): the lattice of before, not a half-tried one
    ('app.js', "import { healPass, glidePass, climbPass, applyPins, findMotifs } from './heal.js';\n", "import { healPass, glidePass, climbPass, applyPins, findMotifs, rewind } from './heal.js';\n", 1),
    ('app.js', "  const s = S.solver, c = S.carrier; if (!s || !c || S.healing || S.seedPending || S.freezing || lockedHint()) return;\n", "  const c = S.carrier; if (!S.solver || !c || S.healing || S.seedPending || S.freezing || lockedHint()) return;\n", 1),
    ('app.js', "  while (S.pumping) await yieldTask();                                          // let the running batch finish\n  const lines = [];",
     "  while (S.pumping) await yieldTask();                                          // let the running batch finish\n  if (S.carrier !== c) { S.healing = false; syncHealButtons(); return; }\n  const s = S.solver, u0 = Float64Array.from(s.u), k0 = s.steps, n0 = s.snapshots.length, p0 = S.pins.length;\n  const lines = [];", 1),
    ('app.js', "  } catch (e) { console.error(e); setStatus('heal error: ' + e.message); S.healError = e.message; }\n", "  } catch (e) { rewind(s, u0, k0, n0); S.pins.length = p0; console.error(e); setStatus('heal error: ' + e.message); S.healError = e.message; }\n", 1),
    # the steps, the field and the snapshots belong together: a batch that fails leaves them as they were (read: the steps whose field the page has)
    ('solver_gpu.js', "  async _step(nsteps) {\n    const enc = this.dev.createCommandEncoder();\n",
     "  get read() { return this.from ?? this.steps; }\n  async _step(nsteps) {\n    const from = this.from = this.steps, shots = this.snapshots;\n    try { return await this._batch(nsteps, shots); } catch (e) { if (this.snapshots === shots) this.steps = from; throw e; } finally { this.from = null; }\n  }\n  async _batch(nsteps, shots) {\n    const enc = this.dev.createCommandEncoder();\n", 1),
    ('solver_gpu.js', "    for (const { st, isSnap } of snaps) {\n", "    const got = []; let u = this.uHost;\n    for (const { st, isSnap } of snaps) {\n", 1),
    ('solver_gpu.js', "      if (isSnap) this.snapshots.push(arr);\n      this.uHost = arr;\n    }\n", "      if (isSnap) got.push(arr);\n      u = arr;\n    }\n    if (this.snapshots === shots) { shots.push(...got); this.uHost = u; }      // (else: a new seed came in meanwhile)\n", 1),
]
PATCHES['assemble'] += [                                                      # the labels of the bounding box follow the theme, as in Model
    ('view.js', "    if (this.w) { this.recolour(); this.setStep(this.step, this.tick);", "    if (this.w) { this.recolour(); this.setBBox(); this.setStep(this.step, this.tick);", 1),
]
PATCHES['simulate'] += [
    ('app.js', "import { GpuSolver, getDevice } from './solver_gpu.js';\n", "import { GpuSolver, getDevice } from './solver_gpu.js';\nimport { deviceGone, newDevice, repeats } from '../../shared/gpu.js';\n", 1),
    ('app.js', "A.device = await getDevice(); A.gpuAvailable = !!A.device;\n", "A.device = await getDevice(); A.gpuAvailable = !!A.device; gpuWatch();\n", 1),
    ('app.js', "const waitIdle =", SIM_GPU, 1),
    # readAt: the iteration of the state that the page has (read from the device, or handed to it)
    ('solver_gpu.js', "    st.iteration = c.iter; st.residual = c.resid; md.kePrev = c.kePrev;\n", "    st.iteration = md.readAt = c.iter; st.residual = c.resid; md.kePrev = c.kePrev;\n", 1),
    ('solver_gpu.js', "  _uploadState(b) {\n    const md = this.models[b], st = md.st, { N, M, K } = this.sizes, L = this.L, PB = this.PB;\n", "  _uploadState(b) {\n    const md = this.models[b], st = md.st, { N, M, K } = this.sizes, L = this.L, PB = this.PB; md.readAt = st.iteration;\n", 1),
    ('app.js', "  if (A.busy || !A.model) return;\n  A.busy = true;\n  try {\n    await syncSolver();\n", "  if (A.busy || !A.model) return;\n  A.busy = true; const dev = A.gpu?.dev;\n  try {\n    await syncSolver();\n", 1),
    ('app.js', "  } catch (e) { console.error(e); status('solver error: ' + e.message, 'warn'); stopRun(); }\n  finally { A.busy = false; }",
     "  } catch (e) {\n    if (await gpuFailed(dev)) return;                                        // the run goes on with the next frame\n    console.error(e); status('solver error: ' + e.message, 'warn'); stopRun();\n  } finally { A.busy = false; }", 1),
    ('app.js', "  A.busy = true;\n  try {\n    await syncSolver();\n    const t0 = performance.now();\n    if (A.gpu) {                                                     // GPU: a few", "  A.busy = true; const m = A.model, dev = A.gpu?.dev, end = m.st.iteration + n;\n  try {\n    await syncSolver();\n    const t0 = performance.now();\n    if (A.gpu) {                                                     // GPU: a few", 1),
    ('app.js', "    afterSteps(); proto.onRunEnd(); finishRun();\n  } finally { A.busy = false; }\n",
     "    afterSteps(); proto.onRunEnd(); finishRun(); return;\n  } catch (e) { if (A.model === m && !await gpuFailed(dev)) throw e; } finally { A.busy = false; }\n  await new Promise(r => setTimeout(r, 30));                          // the rest of the step, unless something else was asked for meanwhile\n  if (A.model === m && !A.running && !A.busy && m.st.iteration < end) await stepN(end - m.st.iteration);\n", 1),
    ('app.js', "for (let left = n, first = true; left > 0;) {", "for (let left = n, first = true; left > 0 && A.model === m;) {", 1),      # (a reset during the step)
    ('app.js', "  if (A.gpu && !A.running) await syncFromGpu();\n  A.results = A.model.results();\n", "  if (A.gpu && !A.running) { const dev = A.gpu.dev; try { await syncFromGpu(); } catch (e) { if (!await gpuFailed(dev)) throw e; } }\n  A.results = A.model.results();\n", 1),
    ('app.js', "    A.gpu.compileInfo().then((msgs) => { const err", "    const g = A.gpu; g.compileInfo().then((msgs) => { if (A.gpu !== g || gpuBack) return; const err", 1),
    # the charts of the calibration follow the theme, and come back with the others
    ('app.js', "view.applyTheme(); knots?.renderChips(); drawChart(); });\n", "view.applyTheme(); knots?.renderChips(); drawChart(); calib?.redraw?.(); });\n", 1),
]
# the help pages: (regular expression, replacement). How a test is fitted is said in the app, not in Theory. WeaveSim's own page
# has these changes too since 28 Dec 2026, so a passage may be found once (an older WeaveSim) or not at all
PAGES = {
    'simulate/theory.html': [
        (r' \(up to [\d.]+ in the force calibration example, README\)', ''),
        (r' Calibration itself lives in the app .*? replicas are averaged\.', ' A physical test is fitted in the app, in the group Test.'),
        (r'<li>Calibration on one topology .*?</li>', '<li>Values fitted on one weave may not hold for another shape.</li>'),
    ],
}
# the help pages of WeaveAid itself, in method/: the links of the three apps go there. The apps' own pages come along as they are
HELP = {'model/Tri-Weave-Lattice-Equations.html': 'method/model.html', 'assemble/WeaveTogether-Method.html': 'method/assemble.html',
        'simulate/theory.html': 'method/simulate.html'}
# the last line of each app.js: what the shell (weave/workspaces/*.js) calls
HOOKS = {
    'model': "WS.app = { S, view, api: S.api, openFile, exportLattice, setCarrier, setStatus, loadCarrierByName, setTheme, syncRun, unfreeze, freezeNow, setCentre, nearestCarrierVertex, selectLath, selectVertex, clearSelection, lockedHint };",
    'assemble': "WS.app = { S, get view() { return view; }, get history() { return history; }, parseMesh, setLattice, loadCase, replan, planBase, runPlan, setScale, status, saveSettings: () => saveSettings(), exportPlan, exportTapes, patternExport, MODELS, SYNTHETIC, pickCell, toggleCentre, markAt, setMarkShow, setLengthSel, selectPiece, clearLengthSel, PATTERNS, get charts() { return charts; } };",
    'simulate': "WS.app = { A, get view() { return view; }, Scene, setScene, readFileList, loadExample, status, startRun, stopRun, pending: () => goalSignature() !== A.goalSig || paramSignature() !== A.paramSig, export3dm, EXAMPLES, select, boxSelect, mergeSelection, setLathSelection, setPieceSelection, setMode, refreshOverlays, updateUtmReadout, rebuildTopology, updateWeaveReadout, fsplit, updateSummaries, get disc() { return disc; }, get display() { return display; } };",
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
    page = page_fragment((src / 'index.html').read_text(encoding='utf-8'), ws)
    for old, new in HELP.items():
        page = page.replace(f'href="{old}"', f'href="{new}"')
    (out / 'workspace.html').write_text(page, encoding='utf-8')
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
        for find, new in PAGES.get(f'{ws}/{doc.name}', []):
            t2, n = re.subn(find, lambda _: new, t2)
            if n > 1:
                fail(f'{ws}/{doc.name}: expected once at most, found {n} times: {find}')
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
