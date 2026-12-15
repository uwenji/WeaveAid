// The relaxed shape, from Simulate to Assemble (Ji, 7 Dec 2026: "Build it as a shared shape"). The record and what it
// holds: shared/shape-store.js. Two sides, each made in its workspace's definition:
//
//   simulateShape(m)   reads the place of every knot out of the solver's state and shares it: by itself when a run ends
//                      converged, or when "Share the shape now" is pressed (Results). Nothing in Simulate changes.
//   assembleShape(m)   a notice on the view when Simulate has a shape of this lattice (Show / Keep), a switch in Display.
//                      The plan, the joints, the lengths and the marks are never touched: the view alone is given a
//                      stand-in for the weave whose sites and knots lie where Simulate left them.
//
// Both use only what the apps already hand to the shell (WS.app): no patch in tools/import_apps.py is needed.
import { shapeStore, sameShape, matchKnots } from '../shared/shape-store.js';

const ids = new WeakMap(); let nId = 0;
const ident = (o) => { if (!o) return 0; if (!ids.has(o)) ids.set(o, ++nId); return ids.get(o); };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const int = (n) => Math.round(n).toLocaleString('en-US');
/** a length in centimetres, to about two figures */
export const cmText = (v) => (v >= 9.95 ? v.toFixed(0) : v >= 0.995 ? v.toFixed(1) : v.toFixed(2)) + ' cm';
const UNIT_CM = { mm: 0.1, cm: 1, m: 100 };                          // one length unit of a scene, in centimetres
const STYLE = '.wv-banner.wv-shape{ border-left-color: var(--accent); } .wv-sw[aria-disabled="true"]{ opacity: .4; cursor: default; } .wv-shape-row .wv-btn{ margin-top: 4px; } .wv-shape-row .readout{ margin: 2px 0 0; } .wv-shape-row .readout[hidden]{ display: none; } .wv-shape-row .wv-btn:disabled{ opacity: .45; cursor: default; border-color: var(--border); }';
function styleOnce(m) { if (m.root.querySelector('style[data-wv-shape]')) return; const s = document.createElement('style'); s.dataset.wvShape = '1'; s.textContent = STYLE; m.root.append(s); }

// ------------------------------------------------------------------------------------------------ Simulate
/** The shape Simulate shows now: { n, K0, K, N, info }, in model units (the scene's lengths ÷ the scale of its mesh), or
 *  null when there is nothing to read. A knot now is half way between the points where its two laths touch. The contact
 *  slides along a lath while the weave settles, so it is read at the solver's own place for it (st.u: segment and
 *  fraction along the strand), not at the node where the knot was woven. */
export function readShape(a) {
  const model = a && a.model, st = model && model.st, topo = a && a.topo, mesh = a && a.mesh; if (!st || !topo || !mesh || !a.scene) return null;
  const n = st.knotEdges.length, sc = +a.scene.mesh.scale || 1, X = st.X; if (!n) return null;
  const K0 = new Float64Array(3 * n), K = new Float64Array(3 * n), N = new Float64Array(3 * n), mv = new Float64Array(n);
  const pa = [0, 0, 0], pb = [0, 0, 0], ta = [0, 0, 0], tb = [0, 0, 0];
  // the direction of a lath at its nodes: its two chords there, each of length one, added (as the solver: solver_cpu.js · _prepare).
  // One chord alone leans to the next knot, and the normal of the crossing with it
  const Tn = new Float64Array(X.length), nSeg = st.segI0.length;
  for (let g = 0; g < nSeg; g++) {
    const i0 = 3 * st.segI0[g], i1 = 3 * st.segI1[g], ex = X[i1] - X[i0], ey = X[i1 + 1] - X[i0 + 1], ez = X[i1 + 2] - X[i0 + 2], l = Math.max(Math.hypot(ex, ey, ez), 1e-12);
    Tn[i0] += ex / l; Tn[i0 + 1] += ey / l; Tn[i0 + 2] += ez / l; Tn[i1] += ex / l; Tn[i1 + 1] += ey / l; Tn[i1 + 2] += ez / l;
  }
  for (let i = 0; i < Tn.length; i += 3) { const l = Math.hypot(Tn[i], Tn[i + 1], Tn[i + 2]) || 1; Tn[i] /= l; Tn[i + 1] /= l; Tn[i + 2] /= l; }
  const at = (s, u, p, t) => {                                       // the point of a lath at u, and its direction there (as the solver: solver_cpu.js · _segment)
    const nseg = st.segOffset[s + 1] - st.segOffset[s], i = Math.min(Math.max(Math.floor(u), 0), Math.max(nseg - 1, 0)), f = Math.min(Math.max(u - i, 0), 1), g = st.segOffset[s] + i, i0 = 3 * st.segI0[g], i1 = 3 * st.segI1[g];
    for (let c = 0; c < 3; c++) { p[c] = X[i0 + c] * (1 - f) + X[i1 + c] * f; t[c] = Tn[i0 + c] * (1 - f) + Tn[i1 + c] * f; }
  };
  for (let c = 0; c < n; c++) {
    const e = st.knotEdges[c], kn = topo.knots.get(e); if (!kn) return null;
    at(kn.a[0], st.u[2 * c], pa, ta); at(kn.b[0], st.u[2 * c + 1], pb, tb);
    let d2 = 0;
    for (let k = 0; k < 3; k++) { const k0 = mesh.edgeMidpoints[3 * e + k] / sc, k1 = 0.5 * (pa[k] + pb[k]) / sc; K0[3 * c + k] = k0; K[3 * c + k] = k1; d2 += (k1 - k0) * (k1 - k0); }
    mv[c] = Math.sqrt(d2);
    const nx = ta[1] * tb[2] - ta[2] * tb[1], ny = ta[2] * tb[0] - ta[0] * tb[2], nz = ta[0] * tb[1] - ta[1] * tb[0], l = Math.hypot(nx, ny, nz), la = Math.hypot(ta[0], ta[1], ta[2]), lb = Math.hypot(tb[0], tb[1], tb[2]);
    if (l > 0.2 * la * lb) { N[3 * c] = nx / l; N[3 * c + 1] = ny / l; N[3 * c + 2] = nz / l; }   // (two laths that run nearly along each other give no normal)
  }
  const sorted = Float64Array.from(mv).sort(), max = sorted[n - 1]; if (!Number.isFinite(max)) return null;   // a solve that blew up is not a shape
  // the lattice edge, for "the same shape?" (the median edge of the mesh, in model units)
  const L = new Float64Array(mesh.nE); for (let e = 0; e < mesh.nE; e++) { const i = 3 * mesh.E[2 * e], j = 3 * mesh.E[2 * e + 1]; L[e] = Math.hypot(mesh.V[i] - mesh.V[j], mesh.V[i + 1] - mesh.V[j + 1], mesh.V[i + 2] - mesh.V[j + 2]) / sc; } L.sort();
  return { n, K0, K, N, info: { scene: a.sceneName || '', iteration: st.iteration | 0, converged: !!model.converged, residual: st.residual, max, median: sorted[n >> 1], edge: L[L.length >> 1] || 0, cm: sc * (UNIT_CM[a.scene.units && a.scene.units.length] || 1) } };
}

export function simulateShape(m) {
  const A = () => (m.WS.app ? m.WS.app.A : null);
  const keyOf = (a) => `${ident(a.model)}:${a.model.st.iteration}`;
  let sharedKey = '', el = null, last = '';
  /** share what Simulate shows now. asked: by the button (the state is fetched from the GPU first, as the app does
   *  before it reads results; a run that ended has done that itself) */
  async function share(asked = false) {
    const a = A(); if (!a || !a.model || a.running) return null;
    if (asked && a.gpu) { try { await a.gpu.download(0); } catch (e) { console.error(e); } }
    const shape = readShape(a); if (!shape) return null;
    sharedKey = keyOf(a);
    const r = shapeStore.record;
    if (r && r.source === 'simulate' && sameShape(r, shape, 1e-4 * (shape.info.edge || 1))) { r.info = { ...shape.info, converged: r.info.converged || shape.info.converged }; return r; }   // nothing moved: nobody is asked again
    return shapeStore.set(shape, 'simulate');
  }
  // a run that ended converged shares its shape, also while another workspace is in front
  setInterval(() => { const a = A(); if (!a || !a.model || a.running || a.busy || !a.model.converged || !(a.model.st.iteration > 0) || keyOf(a) === sharedKey) return; share(false); }, 400);
  return {
    share,
    /** the line in Results: what Assemble has, and the button for a state that has not converged */
    mount(host) {
      styleOnce(m); el = host; host.className = 'wv-shape-row';
      host.innerHTML = '<div class="subhead">relaxed shape</div><div class="hint" data-k="txt"></div><button type="button" class="wv-btn" data-k="share" title="Assemble is offered the shape as it is now, also when the solver has not converged">Share the shape now</button>';
      host.querySelector('[data-k="share"]').addEventListener('click', () => { share(true).then(() => this.update()); });
    },
    update() {
      if (!el) return; const a = A(), r = shapeStore.record, mine = r && r.source === 'simulate' ? r : null;
      const has = !!(a && a.model && a.model.st.iteration > 0), cur = has && keyOf(a) === sharedKey && !!mine;
      const what = mine ? `iteration ${int(mine.info.iteration)}${mine.info.converged ? ', converged' : ', not converged'}. The knots moved up to ${cmText(mine.info.max * mine.info.cm)}.` : '';
      const txt = cur ? `Shared with Assemble: ${what}`
        : mine ? `Shared with Assemble earlier: ${what} ${a && a.running ? 'The solver is running.' : 'The scene has moved on since: the new shape is shared when the solver has converged.'}`
          : a && a.running ? 'The solver is running. When it has converged, Assemble is offered the relaxed shape.'
            : 'Not shared yet. When the solver has converged, Assemble is offered the relaxed shape.';
      const off = !has || !!a.running || cur, key = txt + '|' + off; if (key === last) return; last = key;
      el.querySelector('[data-k="txt"]').textContent = txt; el.querySelector('[data-k="share"]').disabled = off;
    },
  };
}

// ------------------------------------------------------------------------------------------------ Assemble
/** the turn Assemble gave the lattice (File, Model option, top of the model): the rotation R with V = R · raw, one of
 *  the 24 that map axes to axes; null when there is none (then the weave is not the lattice file's) */
function turnOf(raw, V) {
  const n = raw.length / 3; if (!n || V.length !== raw.length) return null;
  const pick = []; for (let k = 0; k < Math.min(n, 16); k++) pick.push(Math.floor(k * (n - 1) / Math.max(1, Math.min(n, 16) - 1)));
  const tol = (i) => 1e-9 * (1 + Math.abs(V[i]));
  for (const p of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) for (let sg = 0; sg < 8; sg++) {
    const s = [sg & 1 ? -1 : 1, sg & 2 ? -1 : 1, sg & 4 ? -1 : 1], even = (p[0] === 0 && p[1] === 1) || (p[0] === 1 && p[1] === 2) || (p[0] === 2 && p[1] === 0);
    if ((even ? 1 : -1) * s[0] * s[1] * s[2] < 0) continue;                                    // a mirror: Assemble never mirrors
    let ok = true; for (const v of pick) { for (let c = 0; c < 3 && ok; c++) if (Math.abs(V[3 * v + c] - s[c] * raw[3 * v + p[c]]) > tol(3 * v + c)) ok = false; if (!ok) break; }
    if (ok) return (x, o, out, q) => { out[q] = s[0] * x[o + p[0]]; out[q + 1] = s[1] * x[o + p[1]]; out[q + 2] = s[2] * x[o + p[2]]; };
  }
  return null;
}
/** the weave as the view is to draw it on a shape: w itself with its sites, normals and knots where the shape has them.
 *  null when the shape is not of this lattice, or the weave is not the lattice's own hexagonal one. */
function relaxedWeave(rec, s) {
  const w = s.w, raw = s.raw && s.raw.V; if (!w || !raw || !rec) return null;
  if (!w.pattern || w.pattern.id !== 'hex' || w.refined || w.x || raw.length !== 3 * w.nV || rec.n !== w.nE) return null;
  const R = turnOf(raw, w.V); if (!R) return null;
  const nV = w.nV, nE = w.nE, a = +s.aLattice || +s.a || 1, P = new Float64Array(3 * nE);
  for (let e = 0; e < nE; e++) { const [p, q] = w.edges[e]; for (let c = 0; c < 3; c++) P[3 * e + c] = 0.5 * (raw[3 * p + c] + raw[3 * q + c]); }
  const idx = matchKnots(rec.K0, P, 1e-3 * a); if (!idx) return null;
  // knots: Simulate's. Sites: each moves as the knots round it do on average (no site is asked to go further than its knots)
  const mid = new Float64Array(3 * nE), V = Float64Array.from(w.V), cnt = new Float64Array(nV), d = [0, 0, 0], dr = [0, 0, 0], mv = new Float64Array(3 * nV);
  for (let e = 0; e < nE; e++) {
    const q = 3 * idx[e], [va, vb] = w.edges[e]; R(rec.K, q, mid, 3 * e);
    for (let c = 0; c < 3; c++) d[c] = rec.K[q + c] - rec.K0[q + c];
    R(d, 0, dr, 0);
    for (const v of [va, vb]) { cnt[v]++; for (let c = 0; c < 3; c++) mv[3 * v + c] += dr[c]; }
  }
  for (let v = 0; v < nV; v++) if (cnt[v]) for (let c = 0; c < 3; c++) V[3 * v + c] += mv[3 * v + c] / cnt[v];
  // normals of the sites as Assemble makes them (weave.js · vertexNormals), from the oriented triangles it holds
  const F = w.F, N = new Float64Array(3 * nV);
  for (let t = 0; t < F.length; t += 3) {
    const i = F[t], j = F[t + 1], k = F[t + 2], ux = V[3 * j] - V[3 * i], uy = V[3 * j + 1] - V[3 * i + 1], uz = V[3 * j + 2] - V[3 * i + 2], vx = V[3 * k] - V[3 * i], vy = V[3 * k + 1] - V[3 * i + 1], vz = V[3 * k + 2] - V[3 * i + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const x of [i, j, k]) { N[3 * x] += nx; N[3 * x + 1] += ny; N[3 * x + 2] += nz; }
  }
  for (let v = 0; v < nV; v++) { const l = Math.hypot(N[3 * v], N[3 * v + 1], N[3 * v + 2]) || 1; N[3 * v] /= l; N[3 * v + 1] /= l; N[3 * v + 2] /= l; }
  // normals at the knots: the crossing's own (the two laths' directions crossed), turned to the side Assemble's normals point to
  const nrm = new Float64Array(3 * nE), nr = [0, 0, 0];
  for (let e = 0; e < nE; e++) {
    const [va, vb] = w.edges[e]; let nx = N[3 * va] + N[3 * vb], ny = N[3 * va + 1] + N[3 * vb + 1], nz = N[3 * va + 2] + N[3 * vb + 2]; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    R(rec.N, 3 * idx[e], nr, 0);
    if (Math.hypot(nr[0], nr[1], nr[2]) > 0.5) { const sg = nr[0] * nx + nr[1] * ny + nr[2] * nz < 0 ? -1 : 1; nx = sg * nr[0]; ny = sg * nr[1]; nz = sg * nr[2]; }
    nrm[3 * e] = nx; nrm[3 * e + 1] = ny; nrm[3 * e + 2] = nz;
  }
  const p = Object.create(w); p.V = V; p.N = N; p.edgeMid = mid; p.edgeNrm = nrm; p.relaxed = rec.version;
  return p;
}

export function assembleShape(m) {
  const app = () => m.WS.app, S = () => (m.WS.app ? m.WS.app.S : null);
  const st = { on: false, shown: null };                             // on: the switch · shown: the shape Assemble shows when on (it may be an earlier one, kept)
  const cache = new Map();                                           // shape → its stand-in for the weave in front
  let hooked = false, ui = null, banner = null, last = '', tried = '';
  /** the stand-in for the weave on shape rec, or null (worked out once for a shape and a weave) */
  function standIn(rec) {
    const s = S(); if (!s || !s.w || !rec) return null;
    const key = `${rec.version}:${ident(s.w)}:${ident(s.raw)}`; let c = cache.get(rec);
    if (!c || c.key !== key) { let p = null; try { p = relaxedWeave(rec, s); } catch (e) { console.error(e); } c = { key, p }; cache.set(rec, c); for (const r of [...cache.keys()]) if (r !== shapeStore.record && r !== st.shown && r !== rec) cache.delete(r); }
    return c.p;
  }
  /** every time the app hands a weave to its view (a new plan, another lath length), the view gets the stand-in instead
   *  while the switch is on. The app and its planner go on with the weave itself. */
  function hook() {
    const A = app(), v = A && A.view; if (hooked || !v) return; hooked = true;
    const setModel = v.setModel;
    v.setModel = function (w, plan, opts, more) { const s = S(), p = st.on && st.shown && s && w === s.w ? standIn(st.shown) : null; return setModel.call(this, p || w, plan, opts, more); };
  }
  const drawn = () => { const A = app(), v = A && A.view; return !!(v && v.w && v.w.relaxed); };
  /** draw the same plan again, on the shape the switch asks for; what the app had put on the view comes back */
  function redraw() {
    const A = app(), v = A && A.view, s = S(); if (!v || !v.plan || !s || !s.wx) return;
    const marks = v.markers, centres = v.centreCells;
    v.setModel(s.wx, v.plan, v.opts, { keepCamera: true });
    if (marks && marks.length) v.setMarkers(marks);
    if (centres) v.setCentres(centres);
    if (s.selSet && s.selSet.length) v.selectPieces(s.selSet); else if (s.selPiece >= 0) v.selectPiece(s.selPiece);
  }
  const refresh = () => { last = ''; tried = ''; update(); };
  /** show shape rec (the notice's "Show relaxed shape" / "Update") */
  function show(rec) { if (!standIn(rec)) return; st.shown = rec; st.on = true; shapeStore.take('assemble'); redraw(); refresh(); }
  /** the switch: on shows the shape Simulate has now (or the earlier one that was kept, when Simulate's is of another lattice) */
  function setOn(on) {
    const rec = shapeStore.record;
    if (on) { const use = rec && standIn(rec) ? rec : st.shown && standIn(st.shown) ? st.shown : null; if (!use) return; st.shown = use; st.on = true; if (use === rec) shapeStore.take('assemble'); }
    else st.on = false;
    redraw(); refresh();
  }
  const moved = (rec) => { const s = S(); return cmText(rec.info.max * (+s.scale || 1)); };
  const how = (rec) => `${rec.info.scene ? 'scene ' + rec.info.scene + ', ' : ''}iteration ${int(rec.info.iteration)}${rec.info.converged ? ', converged' : ', not converged'}`;
  /** what the (i) beside "relaxed shape" says; where the shape comes from is added to it while there is one */
  const TIP = 'Draws the plan on the shape Simulate found for this lattice. The plan, the joints, the lengths and the marks stay the designed ones. Hexagonal weave only.';

  function update() {
    hook(); if (!ui) return;
    const s = S(), A = app(); if (!s || !s.w || !s.plan || !A.view) return;
    const rec = shapeStore.record, hex = !!(s.w.pattern && s.w.pattern.id === 'hex' && !s.w.refined && !s.w.x);
    if (st.shown && !rec) { st.shown = null; st.on = false; }                               // the lattice changed: the shape is gone
    if (st.shown && hex && !standIn(st.shown)) { st.shown = null; st.on = false; }          // … or it is not this lattice's
    const fits = hex && !!rec && !!standIn(rec), shownOk = hex && !!st.shown && !!standIn(st.shown);
    const can = fits || shownOk, want = st.on && shownOk;
    // the view shows the other shape (the pattern went to the hexagonal weave or away from it): draw again, once
    if (want !== drawn()) { const k = `${want}:${ident(A.view.w)}:${ident(A.view.plan)}`; if (k !== tried) { tried = k; redraw(); } }
    const newer = want && fits && st.shown !== rec;
    // under the switch (Ji, 15 Dec: the description here was "infobesity"): one result line while the relaxed shape is shown,
    // nothing while it is only on offer, a few words when the switch cannot be used. What the switch does, and where the
    // shape comes from, is behind the (i) at the label.
    const hint = !hex ? 'hexagonal weave only'
      : want ? `knots moved up to ${moved(st.shown)}${st.shown.info.converged ? '' : ' · <span class="warn">not converged</span>'}${newer ? ' · newer shape in Simulate' : ''}`
        : fits ? ''
          : rec ? 'another lattice in Simulate'
            : 'none yet: run Simulate';
    const from = want ? st.shown : fits ? rec : null, tip = TIP + (from ? ` From ${esc(how(from))}.` : '');
    // the notice on the view: Simulate has a shape Assemble has not been asked about (the lattice's own notice goes first)
    const ask = fits && shapeStore.stale('assemble') && (!m.banner || m.banner.hidden);
    const text = !ask ? '' : want ? `The relaxed shape changed in <b>Simulate</b>: the knots now lie up to ${moved(rec)} from the design.` : `<b>Simulate</b> has relaxed this lattice: the knots moved up to ${moved(rec)}.`;
    const key = [hint, tip, want, can, text].join('|'); if (key === last) return; last = key;
    ui.sw.setAttribute('aria-checked', String(!!want)); ui.sw.setAttribute('aria-disabled', String(!can)); ui.sw.title = can ? 'draw the plan on the shape Simulate found, or on the designed one' : hint;
    ui.hint.innerHTML = hint; ui.hint.hidden = !hint; ui.info.dataset.tipText = tip;
    banner.innerHTML = ask ? `<span class="t">${text}</span><span class="b"><button type="button" class="wv-btn primary" data-sa="show">${want ? 'Update' : 'Show relaxed shape'}</button><button type="button" class="wv-btn" data-sa="keep">${want ? 'Keep current' : 'Keep designed shape'}</button></span>` : '';
    banner.hidden = !ask;
  }

  return {
    state: st, update, redraw, show, setOn,
    /** the switch at the top of Display (sec: the Display section) and the notice on the view */
    mount(sec) {
      styleOnce(m);
      const body = sec && sec.querySelector('.body'); if (!body) return;
      const box = document.createElement('div'); box.className = 'wv-shape-row';
      // (the (i) is one of the app's own: app.js · initTips shows its data-tip-text on hover, focus and tap)
      box.innerHTML = `<div class="subhead">shape</div><div class="wv-swrow"><span>relaxed shape <button class="info" type="button" aria-label="about the relaxed shape" data-tip-text="${TIP}">i</button></span><button type="button" class="wv-sw" role="switch" aria-label="relaxed shape" aria-checked="false" aria-disabled="true"></button></div><div class="readout" data-k="hint" hidden></div>`;
      body.prepend(box);
      ui = { sw: box.querySelector('.wv-sw'), hint: box.querySelector('[data-k="hint"]'), info: box.querySelector('.info') };
      ui.sw.addEventListener('click', () => { if (ui.sw.getAttribute('aria-disabled') === 'true') return; setOn(ui.sw.getAttribute('aria-checked') !== 'true'); });
      banner = document.createElement('div'); banner.className = 'wv-banner wv-shape'; banner.hidden = true; m.viewport.append(banner);
      banner.addEventListener('click', (e) => {
        const b = e.target.closest('[data-sa]'), rec = shapeStore.record; if (!b || !rec) return;
        if (b.dataset.sa === 'show') show(rec); else { shapeStore.keep('assemble'); refresh(); }
      });
    },
  };
}
