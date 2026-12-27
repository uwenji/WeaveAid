// Lengths, said where they are asked for in Assemble (Ji, 9 and 15 Dec 2026). Three things, each made in the workspace's
// definition (workspaces/assemble.js):
//
//   remainLabels(m)   the remaining length of the lath in hand, at each of its ends: from the end of the lath to the
//                     knot where it leaves the weave at the sub-step shown. One label for each end, a quarter to a third
//                     of the way in from the end, beside the lath, in the size and the type of the bounding-box labels.
//                     Display → layers → "remain" shows and hides them. The tag stands before "bounding box", which
//                     stays the last tag in all three workspaces.
//   barLines(m)       Check → Lengths: what a bar says under the mouse is written under its chart when the bar is
//                     clicked or tapped. On an iPad or an iPhone nothing hovers.
//   wovenBars(m)      Check → Lengths: the bars are coloured by what is woven at the step the History bar shows; a marked
//                     strip has its mark's colour. A drop-down "colour" chooses woven (the default) or highlight (the
//                     bars as they were).
//
// All three use only what the app hands to the shell (WS.app) and its page, and nothing of the plan is touched. The
// numbers are the plan's own (the piece's arc lengths, as the app's line for a selected strip gives them); the places
// are read from the view, so the labels also follow the relaxed shape. wovenBars reads the rows of the charts from
// WS.app.charts (the one thing added to the app's handle for it: tools/import_apps.py · HOOKS).
import * as THREE from 'three';
import { lost } from '../shared/gpu.js';

/** where a label stands on the remaining part, measured from the free end (Ji: "1/3 ~ 1/4 from the ends") */
const FROM_END = 0.3;
/** the label's picture, as the bounding-box labels (assemble/js/view.js · _textSprite): 256 × 64, on a sprite 2.4 a × 0.6 a */
const TEX_W = 256, TEX_H = 64, PAD = 8, SIZE = [2.4, 0.6];
const FONT = '500 30px "IBM Plex Mono", "SFMono-Regular", Menlo, monospace';
/** a length as the bounding box writes its sizes */
const cmText = (cm) => `${cm.toFixed(cm >= 100 ? 0 : 1)} cm`;
/** a length as the Lengths charts write theirs */
const fmt0 = (x) => (Math.abs(x) >= 100 ? x.toFixed(0) : x.toFixed(1));

const STYLE = '.wv-barline{ color: var(--fg); margin: -2px 0 8px; } .wv-barline[hidden]{ display: none; }'
  + ' .readout.lensel .wv-one{ flex: 1 1 auto; min-width: 0; } .readout.lensel:not(.wv-has-one) .wv-one, .readout.lensel.wv-has-one .txt{ display: none; }'
  // Check, colour "woven": the colours of the view (WeaveTogether style guide: grey for what is not woven yet, a light tint
  // for what is woven, vivid for what is in hand), mixed from the tokens. --c is the bar's own colour: the accent, orange for
  // a strip too short to join, its mark's colour for a marked strip (a mark is shown as it was chosen, not as a tint).
  // The lath in hand also has a band behind its row. A selection is an outline: it does not recolour.
  + ' .wv-barcol label{ flex: 0 0 auto; } .wv-barcol select{ flex: 0 1 auto; min-width: 0; }'
  + ' .wv-woven .bar{ --c: var(--accent); } .wv-woven .bar.short{ --c: var(--warn); } .wv-woven .bar.wv-mk{ --c: var(--mk); }'
  + ' .lchart.wv-woven .bar.wv-w0, .wv-disc .wd-chart.wv-woven .bar.wv-w0{ fill: color-mix(in srgb, var(--dim) 30%, var(--panel)); }'
  + ' .lchart.wv-woven .bar.wv-w0.short, .lchart.wv-woven .bar.wv-w0.wv-mk, .wv-disc .wd-chart.wv-woven .bar.wv-w0.wv-mk{ stroke: var(--c); stroke-width: 1px; }'
  + ' .lchart.wv-woven .bar.wv-w1, .wv-disc .wd-chart.wv-woven .bar.wv-w1, .lchart.wv-woven .wv-part{ fill: color-mix(in srgb, var(--c) 55%, var(--panel)); }'
  + ' .lchart.wv-woven .bar.wv-w2, .wv-disc .wd-chart.wv-woven .bar.wv-w2, .lchart.wv-woven .bar.wv-w1.wv-mk, .wv-disc .wd-chart.wv-woven .bar.wv-w1.wv-mk, .lchart.wv-woven .wv-part.wv-mk{ fill: var(--c); }'
  + ' .lchart .wv-part{ --c: var(--accent); pointer-events: none; } .lchart .wv-part.wv-mk{ --c: var(--mk); }'
  + ' .lchart .wv-now{ fill: color-mix(in srgb, var(--accent) 20%, transparent); pointer-events: none; }'
  + ' .lchart.wv-woven .bar:hover, .wv-disc .wd-chart.wv-woven .bar:hover{ stroke: var(--dim); stroke-width: 1px; }'
  + ' .lchart.wv-woven .bar.sel.sel, .wv-disc .wd-chart.wv-woven .bar.sel.sel{ stroke: var(--fg); stroke-width: 1.1px; }';
function styleOnce(m) { if (m.root.querySelector('style[data-wv-lengths]')) return; const s = document.createElement('style'); s.dataset.wvLengths = '1'; s.textContent = STYLE; m.root.append(s); }

// ------------------------------------------------------------------------------------------------ the labels on the view
const _p = new THREE.Vector3(), _t = new THREE.Vector3();
/** the label stands beside its lath, whichever way the lath runs on the screen: pushed off it across its direction, to
 *  the upper side, by half its own size that way and the lath's half width. Runs just before the label is drawn. */
function beside(sp, camera) {
  const ud = sp.userData, par = sp.parent; if (!par) return;
  _p.setFromMatrixPosition(sp.matrixWorld).applyMatrix4(camera.matrixWorldInverse);          // the place, as the camera sees it
  _t.copy(ud.t).transformDirection(par.matrixWorld).transformDirection(camera.matrixWorldInverse);   // the lath's direction there
  let sx = _t.x, sy = _t.y;
  if (camera.isPerspectiveCamera) { sx = _p.x * _t.z - _t.x * _p.z; sy = _p.y * _t.z - _t.y * _p.z; }   // its direction on the screen
  const l = Math.hypot(sx, sy); let nx = 0, ny = 1;
  if (l > 1e-9) { nx = -sy / l; ny = sx / l; if (ny < -1e-6 || (Math.abs(ny) <= 1e-6 && nx < 0)) { nx = -nx; ny = -ny; } }
  const hw = 0.5 * ud.frac * sp.scale.x, hh = 0.5 * ((TEX_H - 2 * PAD) / TEX_H) * sp.scale.y, d = Math.abs(nx) * hw + Math.abs(ny) * hh + ud.gap;
  sp.center.set(0.5 - d * nx / sp.scale.x, 0.5 - d * ny / sp.scale.y);
}
function makeLabel() {
  const cv = document.createElement('canvas'); cv.width = TEX_W; cv.height = TEX_H;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }));
  sp.renderOrder = 7; sp.frustumCulled = false; sp.visible = false;
  sp.userData = { cv, tex, drawn: lost.times, text: null, dark: null, frac: 1, gap: 0, t: new THREE.Vector3(1, 0, 0), cm: 0, end: '' };
  sp.onBeforeRender = (renderer, scene, camera) => beside(sp, camera);
  return sp;
}
/** the text on its panel: the colours and the type of the bounding-box labels, the ends round as Ji drew the tag */
function paint(sp, text, dark) {
  const ud = sp.userData, h = TEX_H - 2 * PAD; if (ud.drawn !== lost.times) { /* the canvas is gone */ ud.cv = document.createElement('canvas'); ud.cv.width = TEX_W; ud.cv.height = TEX_H; ud.tex.image = ud.cv; ud.drawn = lost.times; }
  const ctx = ud.cv.getContext('2d');
  ctx.clearRect(0, 0, TEX_W, TEX_H); ctx.font = FONT;
  const tw = Math.min(TEX_W - 16, ctx.measureText(text).width + 34), x0 = (TEX_W - tw) / 2;
  ctx.fillStyle = dark ? 'rgba(30,32,34,0.92)' : 'rgba(255,255,255,0.94)'; ctx.beginPath(); ctx.roundRect(x0, PAD, tw, h, h / 2); ctx.fill();
  ctx.strokeStyle = dark ? 'rgba(228,229,227,0.5)' : 'rgba(27,29,31,0.4)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = dark ? '#e4e5e3' : '#1b1d1f'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, TEX_W / 2, TEX_H / 2 + 1);
  ud.tex.needsUpdate = true; ud.text = text; ud.dark = dark; ud.frac = tw / TEX_W;
}

/** the sub-step that put the lath in hand: the step shown when it is an "add", else the "add" before it at the same cell
 *  (through the lays and the close that follow). null when no lath is in hand. */
function handStep(v) {
  const plan = v.plan, st = plan && v.step >= 0 && v.step < plan.steps.length ? plan.steps[v.step] : null; if (!st) return null;
  if (st.kind === 'add') return st;
  if (st.kind === 'lay' || st.kind === 'close') for (let k = v.step - 1; k >= st.first && k >= 0; k--) if (plan.steps[k].kind === 'add') return plan.steps[k];
  return null;
}
/** The lath in hand at the sub-step shown, and what is left of it at each end: [{ end: 'start' | 'end', cm, p, t }], p the
 *  place of the label and t the direction of the lath there (out, towards its free end), both in the view's own space.
 *  The lath in hand is the one the "highlight" layer marks (view.js · setStroke): the strip of an "add" sub-step, and
 *  through the lays that follow at the same cell the strip threaded just before. An end that is woven through to its
 *  last knot has nothing left, and no label. */
export function remaining(v) {
  const plan = v.plan, w = v.w; if (!plan || !w || !v.opts || !v.visible.laths) return [];
  const by = handStep(v), pc = by && by.piece; if (!pc || !pc.knots || !(pc.length > 0) || typeof pc.arcOf !== 'function') return [];
  if (v.wShow && by.weaver >= 0 && !v.weaverShown(by.weaver)) return [];                       // a weaver switched off in the History bar
  const si = pc.strand, s = w.strands[si], n = pc.knots.length, a = v.opts.a, us = v.u.uStep.value, mode = v.u.uDeactive.value, dir = v.walkDir(si);
  const ks = pc.kStep || (pc.at ? Array.from(pc.at) : pc.knots.map((i) => plan.knotStep[s.knots[i]]));   // when each of its knots is made (view.js · setLaths)
  let first = -1, last = -1; for (let m = 0; m < n; m++) if (ks[m] <= us) { if (first < 0) first = m; last = m; }
  const add3 = (p, t, d) => [p[0] + d * t[0], p[1] + d * t[1], p[2] + d * t[2]], neg = (t) => [-t[0], -t[1], -t[2]];
  /** the segments of the piece from its knot m outwards, as the view walks them: between its knots, then half of the one past its last knot */
  const outward = (m, fwd) => {
    const list = [];
    if (fwd) for (let q = m; q + 1 < n; q++) list.push({ j: v.walkSeg(si, pc.q0 + q), part: 1 }); else for (let q = m - 1; q >= 0; q--) list.push({ j: v.walkSeg(si, pc.q0 + q), part: 1 });
    list.push({ j: v.walkSeg(si, fwd ? pc.q1 : pc.q0 - 1), part: 0.5 });
    return list.filter((e) => e.j >= 0).map((e) => ({ ...e, len: v.segLenOf(si, e.j) * e.part }));
  };
  /** the place at distance d from knot m along the piece's path on the surface → { p, t } */
  const onPath = (m, fwd, d) => {
    const segs = outward(m, fwd); let left = d, lastSeg = null, f = 0;
    for (const e of segs) { lastSeg = e; if (left <= e.len || e === segs[segs.length - 1]) { f = e.len > 0 ? Math.min(left / e.len, 1) * e.part : 0; break; } left -= e.len; }
    if (!lastSeg) return null;
    const along = fwd ? f : 1 - f, c = v._curveAt(si, lastSeg.j, dir > 0 ? along : 1 - along, false);   // (along: in the direction of the walk)
    return { p: c.p, t: (fwd ? dir > 0 : dir < 0) ? c.t : neg(c.t) };
  };
  const out = [];
  const put = (m, fwd, len, through) => {
    if (!(len > 0.05 * a)) return;
    const drawn = through ? len : outward(m, fwd).reduce((x, e) => x + e.len, 0) || len, d = (1 - FROM_END) * drawn;
    let at = null;
    if (mode === 0) at = onPath(m, fwd, d);                                                 // the remainder lies on the surface, along its path
    if (!at && through) {                                                                   // hangs straight through the place of its first knot (view.js · setLaths)
      const F = v._knotFrame(si, pc.knots[m]), t = v._knotTangent(si, pc.knots[m]).map((x) => x * dir * (fwd ? 1 : -1));
      at = { p: add3([F.p[0] + F.h * F.n[0], F.p[1] + F.h * F.n[1], F.p[2] + F.h * F.n[2]], t, d), t };
    }
    if (!at) {                                                                              // hangs straight on from its outermost knot; hidden: where it would leave the weave
      const f = v._stubStart(si, pc, m, fwd);
      at = { p: add3(f.c0, f.t, mode === 2 ? Math.min(Math.max(0, d - f.used), 0.9 * a) : Math.max(0, d - f.used)), t: f.t };
    }
    out.push({ end: fwd ? 'end' : 'start', cm: len * v.scale, p: at.p, t: at.t });
  };
  if (first < 0) {                                           // in hand, none of its knots made yet: what lies on either side of the knot it makes first
    if (us < pc.intro || mode === 2) return [];
    let m0 = 0; for (let m = 1; m < n; m++) if (ks[m] < ks[m0]) m0 = m;
    const before = pc.arcOf(m0); put(m0, false, before, true); put(m0, true, pc.length - before, true);
  } else {
    if (first > 0) put(first, false, pc.arcOf(first), false);
    if (last < n - 1) put(last, true, pc.length - pc.arcOf(last), false);
  }
  return out;
}

export function remainLabels(m) {
  let chip = null, group = null, labels = [], warned = false;
  const view = () => m.WS.app && m.WS.app.view;
  const drop = () => { for (const sp of labels) sp.userData.tex.dispose(); labels = []; group = null; };
  function update() {
    const v = view(); if (!v || !v.group || !v.visible) return;
    if (v.visible.remain === undefined) { v.visible.remain = true; chip?.classList.add('on'); }   // a fresh page shows them (Ji drew the tag switched on)
    if (v.layers.remain !== group || !group) {                                              // a new lattice clears every layer of the view
      drop(); if (!v.w || !v.plan) return;
      group = new THREE.Group(); group.renderOrder = 7; labels = [makeLabel(), makeLabel()]; group.add(...labels); v._setLayer('remain', group);
    }
    let want = [];
    try { want = remaining(v); } catch (e) { if (!warned) { warned = true; console.warn('Assemble · remain:', e); } }
    const a = v.opts.a, dark = !!v.dark;
    labels.forEach((sp, i) => {
      const q = want[i]; sp.visible = !!q; if (!q) { sp.userData.end = ''; return; }
      const text = cmText(q.cm); if (sp.userData.text !== text || sp.userData.dark !== dark || sp.userData.drawn !== lost.times) paint(sp, text, dark);
      sp.position.set(q.p[0], q.p[1], q.p[2]); sp.scale.set(SIZE[0] * a, SIZE[1] * a, 1);
      sp.userData.t.set(q.t[0], q.t[1], q.t[2]); sp.userData.gap = 0.5 * v.opts.width + 0.12 * a; sp.userData.cm = q.cm; sp.userData.end = q.end;
    });
  }
  return {
    /** before the app starts: the tag among Display's layers, before "bounding box". The app's own handler on the tags
     *  switches the layer (app.js: view.setVisible(tag's layer, on)) */
    mount() {
      const bb = m.root.querySelector('#chips [data-layer="bbox"]'); if (!bb) return;
      chip = document.createElement('button'); chip.className = 'chip on'; chip.dataset.layer = 'remain'; chip.textContent = 'remain';
      chip.title = 'the remaining length of the lath in hand at each of its ends, in centimetres: from the end of the lath to the knot where it leaves the weave';
      bb.before(chip);
    },
    /** once the app runs: the labels follow the view. The view redraws its marks on the lath in hand in setStroke — at
     *  every sub-step, tick, change of the remainder, of the laths, of the theme — so the labels are set right after it */
    start() {
      const v = view(); if (!v) return;
      for (const k of ['setStroke', 'setVisible', 'setScale']) {
        const f = v[k]; if (typeof f !== 'function') { console.warn(`Assemble · remain: the view has no ${k}()`); continue; }
        v[k] = function (...args) { const r = f.apply(this, args); update(); return r; };
      }
      update();
      document.fonts?.load(FONT).then(() => { for (const sp of labels) sp.userData.text = null; update(); }).catch(() => {});   // the type may arrive after the first label
    },
    update,
    /** for the tests: what the labels show now */
    get state() { const v = view(); return { on: !!(v && v.visible.remain), shown: !!(group && group.visible), labels: labels.filter((sp) => sp.visible).map((sp) => ({ end: sp.userData.end, text: sp.userData.text, cm: sp.userData.cm, p: sp.position.toArray(), t: sp.userData.t.toArray(), center: sp.center.toArray(), scale: sp.scale.toArray() })) }; },
  };
}

// ------------------------------------------------------------------------------------------------ Check: the bar's line
/** Check → Lengths. The app writes what a bar stands for into the bar's hover text. Here the same line is shown under
 *  the chart once the bar is clicked or tapped:
 *    strands, before the cut   a line under the chart, while the selection is that strand whole (several strands: how
 *                              many, and their range)
 *    strips, after the cut     one strip selected: its line stands in place of "1 strip selected · … cm"
 *  The lines are read from the selection the app keeps, so they are also right after a click on a lath in the view,
 *  after Esc, "clear" and a new plan. */
export function barLines(m) {
  const strands = m.$('len-strands'), pieces = m.$('len-pieces'), ro = m.$('ro-lensel'), txt = ro && ro.querySelector('.txt');
  if (!strands || !pieces || !ro || !txt) return { update() {} };
  styleOnce(m);
  const line = document.createElement('div'); line.className = 'readout wv-barline'; line.hidden = true; strands.after(line);
  const one = document.createElement('span'); one.className = 'wv-one'; txt.before(one);
  const tipOf = (bar) => (bar.querySelector('title')?.textContent || '').trim();
  const set = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  function update() {
    const app = m.WS.app, S = app && app.S, plan = S && S.plan; if (!S) return;
    const sel = new Set(S.selSet && S.selSet.length ? S.selSet : S.selPiece >= 0 ? [S.selPiece] : []);
    // one strip: what its bar says
    const pb = sel.size === 1 ? pieces.querySelectorAll('rect.bar.sel') : [], t1 = pb.length === 1 ? tipOf(pb[0]) : '';
    set(one, t1); ro.classList.toggle('wv-has-one', !!t1);
    // whole strands: every strip of every strand that has a selected strip is selected
    let t2 = '';
    const sb = sel.size && plan ? [...strands.querySelectorAll('rect.bar.sel')] : [];
    if (sb.length) {
      const per = new Map(); for (const id of sel) { const pc = plan.pieceList[id]; if (pc) per.set(pc.strand, (per.get(pc.strand) || 0) + 1); }
      if (per.size && [...per].every(([si, k]) => plan.pieces[si] && plan.pieces[si].list.length === k)) {
        if (sb.length === 1) t2 = tipOf(sb[0]);
        else { const SL = (S.wx || S.w).strandLen, L = [...per.keys()].map((si) => SL[si] * S.scale); t2 = `${per.size} strands selected · ${fmt0(Math.min(...L))} – ${fmt0(Math.max(...L))} cm`; }
      }
    }
    set(line, t2); if (line.hidden !== !t2) line.hidden = !t2;
  }
  const mo = new MutationObserver(update);
  for (const el of [strands, pieces, ro]) mo.observe(el, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  update();
  return { update, get state() { return { strand: line.hidden ? '' : line.textContent, strip: ro.hidden ? '' : (ro.classList.contains('wv-has-one') ? one.textContent : txt.textContent) }; } };
}

// ------------------------------------------------------------------------------------------------ Check: woven bars
/** what the (i) beside "colour" says */
const BARCOL_TIP = 'woven: a bar follows the History bar. Grey: not picked up yet. Light: woven. Strong, on a band: the lath in hand. A marked strip has its mark\u2019s colour, a strip too short to join stays orange. highlight: every bar alike, the selected ones lit.';
const STATE_WORD = ['not yet', 'woven', 'in hand'], SVG = 'http://www.w3.org/2000/svg';
/** Check → Lengths: the colour of the bars (Ji, 15 Dec 2026: "it could colour the strips that are woven; it connects to
 *  the history bar. And it is even able to show the assigned colour if it has been marked. The colour switch between
 *  highlight and woven could be the dropdown list to choose. And the default is woven.")
 *    woven       a bar says where its strip is at the sub-step the History bar shows: grey while it is not picked up
 *                yet, a light tint once it is in the weave, vivid and on a band across the chart while it is the lath
 *                in hand (the one the "highlight" layer marks in the view). A marked strip (Marker, its check box on)
 *                has its mark's colour; while it is not woven yet its bar is grey with an outline in that colour. A row
 *                that stands for several strips (a strand before the cut) is filled as far as its strips are in the
 *                weave, by length, and has the band while one of them is in hand. The state is also the last word of
 *                the bar's own line (its hover text, and the line under the chart once it is clicked).
 *    highlight   as before: every bar blue, the selected ones lit.
 *  The same colours go onto "strands and their pieces" below the charts. The choice is kept in the browser. */
export function wovenBars(m) {
  const sec = m.$('sec-len'), body = sec && sec.querySelector('.body'), strands = m.$('len-strands'), pieces = m.$('len-pieces');
  if (!body || !strands || !pieces) return { mount() {}, start() {}, update() {}, state: null };
  const KEY = 'sp.barcolour';
  let mode = 'woven', sel = null, last = '', drawn = 0;
  try { if (m.WS.storage.getItem(KEY) === 'highlight') mode = 'highlight'; } catch (e) { /* private mode */ }
  const diagram = () => sec.querySelector('.wd-strands .wd-chart');
  /** a bar's own line without the state, and with it */
  const say = (bar, word) => {
    const t = bar.querySelector('title'); if (!t) return;
    if (bar.__t0 === undefined) bar.__t0 = t.textContent;
    const text = word ? `${bar.__t0} · ${word}` : bar.__t0; if (t.textContent !== text) t.textContent = text;
  };
  const mark = (el, hex) => { el.classList.toggle('wv-mk', !!hex); if (hex) el.style.setProperty('--mk', hex); else el.style.removeProperty('--mk'); };
  const state = (bar, s) => { for (let k = 0; k < 3; k++) bar.classList.toggle('wv-w' + k, k === s); };
  function update() {
    const app = m.WS.app, S = app && app.S, v = app && app.view, plan = S && S.plan, C = app && app.charts;
    const woven = mode === 'woven', dia = diagram();
    for (const el of [strands, pieces, dia]) if (el && el.classList.contains('wv-woven') !== woven) el.classList.toggle('wv-woven', woven);
    if (sel && sel.value !== mode) sel.value = mode;
    if (!plan || !v || v.plan !== plan || !C) return;
    const us = v.u.uStep.value, by = handStep(v), hand = by && by.piece ? by.piece.id : -1, L = plan.pieceList;
    const st = L.map((pc) => (pc.id === hand ? 2 : pc.intro >= 0 && us >= pc.intro ? 1 : 0));
    const mk = new Map(); for (const x of v.markers || []) if (x.kind === 'strip' && x.piece >= 0 && x.hex) mk.set(x.piece, x.hex);
    const key = [mode, drawn, st.join(''), [...mk].join(';')].join('|'); if (key === last) return; last = key;
    for (const [id, el] of [['len-strands', strands], ['len-pieces', pieces]]) {
      const c = C[id]; if (!c) continue;
      for (const x of el.querySelectorAll('.wv-now')) x.remove();
      for (const bar of el.querySelectorAll('rect.bar')) {
        const row = +bar.dataset.r, ids = c.items.slice(row * c.group, (row + 1) * c.group).flatMap((it) => it.ids).filter((x) => L[x]);
        let part = bar.nextElementSibling; if (!part || !part.classList.contains('wv-part')) part = null;
        if (!woven) { say(bar, ''); if (part) part.remove(); continue; }
        if (ids.includes(hand)) {                                                           // the lath in hand: a band behind its row
          const now = document.createElementNS(SVG, 'rect'); now.setAttribute('class', 'wv-now');
          now.setAttribute('x', '0'); now.setAttribute('y', (+bar.getAttribute('y') - (c.rowH - +bar.getAttribute('height')) / 2).toFixed(1)); now.setAttribute('width', String(c.W)); now.setAttribute('height', String(c.rowH));
          bar.ownerSVGElement.prepend(now);
        }
        if (ids.length === 1) {                                                             // one strip: its state
          const s = st[ids[0]]; state(bar, s); mark(bar, mk.get(ids[0])); say(bar, STATE_WORD[s]); if (part) part.remove();
          continue;
        }
        // several strips: filled as far as they are in the weave (by length); a mark's colour when they all carry the same
        let all = 0, done = 0, n = 0; for (const x of ids) { const l = L[x].length || 0; all += l; if (st[x] > 0) { done += l; n++; } }
        const f = all > 0 ? done / all : 0, hex = ids.length && ids.every((x) => mk.get(x) && mk.get(x) === mk.get(ids[0])) ? mk.get(ids[0]) : '';
        state(bar, f >= 1 - 1e-9 ? 1 : 0); mark(bar, hex); say(bar, ids.length ? `${n} woven` : '');
        if (f > 0 && f < 1 - 1e-9) {
          if (!part) { part = document.createElementNS(SVG, 'rect'); part.setAttribute('class', 'wv-part'); for (const k of ['x', 'y', 'height', 'rx']) part.setAttribute(k, bar.getAttribute(k)); bar.after(part); }
          part.setAttribute('width', (Math.max(1.5, +bar.getAttribute('width') * f)).toFixed(1)); mark(part, hex);
        } else if (part) part.remove();
      }
    }
    if (dia) for (const bar of dia.querySelectorAll('rect.bar[data-id]')) {
      const id = +bar.dataset.id; if (!woven || !L[id]) { say(bar, ''); continue; }
      state(bar, st[id]); mark(bar, mk.get(id)); say(bar, STATE_WORD[st[id]]);
    }
  }
  const again = () => { drawn++; update(); };
  return {
    /** before the app starts: the row "colour" at the top of Lengths. Its (i) is one of the app's own (app.js · initTips) */
    mount() {
      styleOnce(m);
      const row = document.createElement('div'); row.className = 'row wv-barcol';
      row.innerHTML = `<label for="wv-sel-barcol">colour <button class="info" type="button" aria-label="about the colour of the bars" data-tip-text="${BARCOL_TIP}">i</button></label><select id="wv-sel-barcol"><option value="woven">woven</option><option value="highlight">highlight</option></select>`;
      body.prepend(row); sel = row.querySelector('select'); sel.value = mode;
      sel.addEventListener('change', () => { mode = sel.value === 'highlight' ? 'highlight' : 'woven'; try { m.WS.storage.setItem(KEY, mode); } catch (e) { /* private mode */ } update(); });
      m.$('btn-defaults')?.addEventListener('click', () => { try { m.WS.storage.removeItem(KEY); } catch (e) { /* private mode */ } });   // "reset all settings" forgets it too
    },
    /** once the app runs: the bars follow the History bar (the view marks the lath in hand in setStroke, at every
     *  sub-step), the marks (setMarkers) and the charts as the app draws them again */
    start() {
      const v = m.WS.app && m.WS.app.view; if (!v) return;
      for (const k of ['setStroke', 'setMarkers']) {
        const f = v[k]; if (typeof f !== 'function') { console.warn(`Assemble · woven bars: the view has no ${k}()`); continue; }
        v[k] = function (...args) { const r = f.apply(this, args); update(); return r; };
      }
      const mo = new MutationObserver(again);
      for (const el of [strands, pieces]) mo.observe(el, { childList: true });                // (the app writes a chart whole; what is added to its rows here is deeper, and not listened to)
      const watchDiagram = () => { const d = diagram(); if (d && !d.__wvSeen) { d.__wvSeen = true; mo.observe(d, { childList: true }); again(); } };
      watchDiagram(); m.syncs.push(watchDiagram);
      again();
    },
    update,
    set(v) { if (sel) { sel.value = v; sel.dispatchEvent(new Event('change')); } },
    /** for the tests: the choice, and what the bars of a chart show now ('len-strands' | 'len-pieces') */
    get mode() { return mode; },
    bars(id) { return [...m.$(id).querySelectorAll('rect.bar')].map((b) => ({ row: +b.dataset.r, state: [0, 1, 2].find((k) => b.classList.contains('wv-w' + k)) ?? -1, mark: b.classList.contains('wv-mk') ? b.style.getPropertyValue('--mk') : '', part: b.nextElementSibling && b.nextElementSibling.classList.contains('wv-part') ? +b.nextElementSibling.getAttribute('width') / +b.getAttribute('width') : null, now: [...b.ownerSVGElement.querySelectorAll('.wv-now')].some((n) => Math.abs(+n.getAttribute('y') + (+n.getAttribute('height') - +b.getAttribute('height')) / 2 - +b.getAttribute('y')) < 0.2), fill: getComputedStyle(b).fill, tip: b.querySelector('title')?.textContent || '' })); },
  };
}
