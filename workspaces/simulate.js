// Simulate: WeaveSim as a workspace. The lattice as a woven structure of laths: loads, supports, the solver, the Monitor.
// See workspaces/model.js for what a definition holds.
import { safeName } from '../shared/lattice.js';
import { optionPanel, rowOf, OPTION, drop, leaveOut } from './common.js';
import { mount as mountDisc, mountStrands, mountJointMoments } from '../shell/disc-panel.js';
import { simulateAdapter } from './disc-adapters.js';
import { simulateShape } from './shape-adapters.js';
import { tidy, tidyReady } from './simulate-text.js';
import { landingURL } from '../shared/landing.js';

const A = (m) => m.WS.app.A;
const ids = new WeakMap(); let nId = 0;
const ident = (o) => { if (!ids.has(o)) ids.set(o, ++nId); return ids.get(o); };
const UNIT_CM = { mm: 0.1, cm: 1, m: 100 };                          // one length unit of the scene, in centimetres
const cmPerUnit = (a) => a.scene.mesh.scale * (UNIT_CM[a.scene.units.length] || 1);
/** model units → the scene's length unit: the lattice's scale (cm per model unit), or 1 when its file gives none */
const meshScale = (lat, unit) => (lat.scale > 0 ? lat.scale / (UNIT_CM[unit] || 1) : 1.0);
const stem = (s) => String(s || 'lattice').replace(/\.\w+$/, '');
/** the lattice edge a of the mesh the scene shows, in the scene's length unit: the median edge (as Assemble and Model give it) */
const edgeCache = new WeakMap();
function edgeA(mesh) {
  if (!mesh || !mesh.nE) return 0;
  if (!edgeCache.has(mesh)) { const V = mesh.V, E = mesh.E, L = new Float64Array(mesh.nE); for (let e = 0; e < mesh.nE; e++) { const i = 3 * E[2 * e], j = 3 * E[2 * e + 1]; L[e] = Math.hypot(V[i] - V[j], V[i + 1] - V[j + 1], V[i + 2] - V[j + 2]); } L.sort(); edgeCache.set(mesh, L[L.length >> 1]); }
  return edgeCache.get(mesh);
}
const n4 = (v) => +(+v).toPrecision(4);
/** Model option as in Model and Assemble (Ji, 6 Dec): the units of the scene, then scale, size and the lattice edge a.
 *  The app has no fields for these (its File section held Open, Save and the Rhino export), so they are made here;
 *  a new scale loads the same mesh again at that scale, what is a length in the scene's weave follows it. */
function modelOption(m) {
  const body = m.root.querySelector('#sec-file > .body'), units = rowOf(m, 'sel-len'); if (!body) return;
  const box = document.createElement('div'); box.className = 'wv-mo';
  box.innerHTML = `<div class="subhead">units</div><div data-k="units"></div>
    <div class="subhead" title="The size of the object: × scales the file's units to the length unit above (× 1 reads them as that unit); or type one size of the bounding box and the object is scaled to it. A lattice from Model or Assemble brings the scale set there.">scale</div>
    <div class="row wv-mo-s"><label for="wv-mo-scale">× model units</label><input type="number" id="wv-mo-scale" class="num sm" min="0.0001" step="0.1" autocomplete="off"><span class="unit">→ <span data-u></span></span></div>
    <div class="row dims"><label>size</label><input type="number" data-ax="0" class="num xs" min="0" step="1" title="width (x)" autocomplete="off"><span class="unit">×</span><input type="number" data-ax="1" class="num xs" min="0" step="1" title="depth (y)" autocomplete="off"><span class="unit">×</span><input type="number" data-ax="2" class="num xs" min="0" step="1" title="height (z)" autocomplete="off"><span class="unit" data-u></span></div>
    <div class="readout" data-k="ro">—</div>`;
  body.prepend(box); if (units) box.querySelector('[data-k="units"]').append(units);
  const h2 = m.root.querySelector('#sec-material > summary h2'); if (h2) h2.textContent = h2.textContent.replace(/Units\s*&\s*/i, '').replace(/^(\d+\s+)?m/, (s) => s.slice(0, -1) + 'M');
  const sIn = box.querySelector('#wv-mo-scale'), dims = [...box.querySelectorAll('[data-ax]')], ro = box.querySelector('[data-k="ro"]');
  const setScale = (s) => {
    const app = m.WS.app, a = app.A; if (!a.scene || !(s > 0) || !Number.isFinite(s)) return;
    const k = s / a.scene.mesh.scale; if (Math.abs(k - 1) < 1e-9) return;
    const sc = app.Scene.fromJSON(a.scene.toJSON(), a.sceneName);
    sc.mesh.scale = +s.toPrecision(8); sc.weave.overhang = +(sc.weave.overhang * k).toPrecision(6);
    if (sc.floor && sc.floor.z != null) sc.floor.z *= k;
    sc.joints = {}; sc.hybrid.pieces = {};                            // joints sit at lengths along the laths: set again (the Joints panel does it)
    app.setScene(sc, a.meshBytes, a.meshName);
    app.status(`scale × ${n4(s)}: the model is ${k > 1 ? 'larger' : 'smaller'} by ${n4(k)}, the overhang follows`);
  };
  sIn.addEventListener('change', () => setScale(+sIn.value));
  for (const d of dims) d.addEventListener('change', () => { const a = A(m), bb = a.mesh?.bbox(), i = +d.dataset.ax, cur = bb ? bb.hi[i] - bb.lo[i] : 0; if (cur > 0 && +d.value > 0) setScale(a.scene.mesh.scale * +d.value / cur); });
  let key = '';
  m.syncs.push(() => {
    const a = A(m); if (!a.scene || !a.mesh) return;
    const u = a.scene.units.length, s = a.scene.mesh.scale, k = `${ident(a.meshBytes)}:${s}:${u}:${a.mesh.nV}`; if (k === key) return; key = k;
    const bb = a.mesh.bbox(), e = edgeA(a.mesh);
    sIn.value = n4(s); dims.forEach((d, i) => { const v = bb.hi[i] - bb.lo[i]; d.value = v >= 100 ? Math.round(v) : +v.toFixed(v >= 10 ? 1 : 2); });
    for (const x of box.querySelectorAll('[data-u]')) x.textContent = u;
    ro.textContent = `lattice edge a = ${n4(e)} ${u} (${n4(e / s)} model units × ${n4(s)})`;
  });
}
const checked = (id) => (m) => !!m.$(id)?.checked;

export default {
  id: 'simulate', name: 'Simulate', icon: 'simulate', blurb: 'the woven structure under load',
  docs: [{ label: 'Guide and method', sub: 'how to use Simulate, the rods, the contact at the knots', href: 'method/simulate.html' }],
  panels: {
    setup: { el: 'panel', title: 'Setup', icon: 'setup', mode: 'left', w: 350 },
    display: { el: 'display', title: 'Display', icon: 'display', mode: 'right', w: 324, closed: true },
    monitor: { el: 'monitor', title: 'Monitor', icon: 'monitor', mode: 'right', w: 324, closed: 'narrow' },   // under Display, in the column below the navigation cube
    option: OPTION,
  },
  /** before the app starts: the File section becomes the Model option panel (what the scene holds, the options of the
   *  Rhino export); the example list, Open, Save and the exports are in the File menu */
  prepare(m) {
    // the landing preset (shared/landing.js): the app starts on the scene it opened last, so the preset's scene is put
    // there before it starts; an address with ?scene=… keeps that one
    const L = m.landing && m.landing.simulate; if (L && L.scene && !new URLSearchParams(m.WS.search).has('scene')) m.WS.storage.setItem('weavesim.example', JSON.stringify(landingURL(L.scene)));
    optionPanel(m, 'sec-file', 'monitor', [rowOf(m, 'sel-example'), rowOf(m, 'file-scene')]); const b = m.$('btn-boxmode'); if (b) b.hidden = true;   // a drag is the window now (select below)
    modelOption(m);
    m.shape = simulateShape(m);                                       // the relaxed shape: shared with Assemble when a run has converged (Ji, 7 Dec)
    m.WS.noFamilyKey = true;                                          // no key "lath families (strands)" on the view (Ji, 6 Dec); the keys of the other colourings stay
    // ---- Discretisation, shared with Assemble (Ji, 5 Dec): the unified panel stands in place of the section's own fields,
    // and of the Discretisation group of the Monitor (its charts are given up; Run, Step and Clear joints are in the
    // panel under "advanced"). The app's fields and buttons stay in the page, hidden: the panel's adapter uses them.
    const ad = m.disc = simulateAdapter(m), dbody = m.root.querySelector('#sec-disc > .body');
    if (dbody) {
      drop(...dbody.children, m.$('mon-disc'));
      const host = document.createElement('div'); dbody.prepend(host);
      const panel = mountDisc(host, ad); m.syncs.push(() => panel.update());
    }
    // Results: the static result (Ji, 5 Dec): every strand with its pieces, and the joints with the moment at them
    const secs = m.$('sections');
    if (secs) {
      const sec = document.createElement('details'); sec.className = 'sec'; sec.id = 'sec-results'; sec.open = true;
      sec.innerHTML = '<summary><span class="chev"></span><h2>Results</h2><span class="sum"></span></summary><div class="body"><div></div><div></div></div>';
      secs.append(sec);
      const [h1, h2] = sec.querySelectorAll('.body > div'), map = mountStrands(h1, ad), list = mountJointMoments(h2, ad);
      m.syncs.push(() => { map.update(); list.update(); });
      // … and what Assemble has of the relaxed shape, with "Share the shape now" for a state that has not converged
      const h3 = document.createElement('div'); sec.querySelector('.body').append(h3); m.shape.mount(h3); m.syncs.push(() => m.shape.update());
    }
    // Test: the test fit (Ji, 19 Dec: "the new standard workflow"). Its section is made here, empty, so that the Test group
    // finds it; workspaces/simulate-test.js fills it once the app has started (ready). The app's own "UTM test" and
    // "Calibration" are left out of the Test group and stay under All.
    const utmSec = m.$('sec-utm');
    if (utmSec) {
      const sec = document.createElement('details'); sec.className = 'sec'; sec.id = 'sec-testfit'; sec.open = true;
      sec.innerHTML = '<summary><span class="chev"></span><h2>Test fit</h2><span class="sum" id="sum-testfit"></span></summary><div class="body" id="testfit-body"></div>';
      utmSec.before(sec); leaveOut(utmSec, m.$('sec-calib'));
    }
    tidy(m);                                                          // what the panels say, and where (Ji, 9 Dec): workspaces/simulate-text.js
    // the play bar as Ji drew it (5 Dec): run, step, reset, how far the solve is of its iterations, then Zero and Step
    // with their numbers. These were the two rows on top of the Monitor: the controls are the app's own, moved here.
    const mx = m.$('nb-maxit'), zb = m.$('btn-zero'), zn = m.$('nb-zero-steps'), sn = m.$('nb-step'); if (!mx || !zb || !zn || !sn) return;
    const bar = document.createElement('div'); bar.id = 'wv-simrun'; bar.className = 'wv-simrun';
    bar.innerHTML = '<span class="grp"><input type="range" id="wv-it" min="0" max="1" value="0" tabindex="-1" aria-label="iterations done, of the maximum"><output id="wv-it-out" class="mono">0</output></span><i class="sep"></i><span class="grp"></span><i class="sep"></i><span class="grp"></span>';
    const sl = document.createElement('label'); sl.htmlFor = 'nb-step'; sl.textContent = 'Step'; sl.title = sn.title;
    const G = bar.querySelectorAll('.grp'); zb.classList.add('wv-flat'); G[0].append(mx); G[1].append(zb, zn); G[2].append(sl, sn); m.viewport.append(bar);   // (a group stays together where the bar has to take two lines)
    const it = G[0].firstElementChild, out = it.nextElementSibling;
    m.syncs.push(() => { const a = A(m), n = a.model ? a.model.st.iteration | 0 : 0, max = Math.max(1, +mx.value || 1, n); if (+it.max !== max) it.max = max; if (+it.value !== n) it.value = n; const t = String(n); if (out.textContent !== t) out.textContent = t; });
  },
  ready(m) {
    tidyReady(m);
    // the app opens the one section it remembers and closes the others. A drawn group has no section heads to open them
    // again, so the sections of the group in front are opened here (seen 19 Dec: an empty Test panel after a reload)
    if (m.group) for (const id of m.group.sections) { const sec = m.$(id); if (sec && sec.tagName === 'DETAILS') sec.open = true; }
    // the Test panel and Monitor › Test (workspaces/simulate-test.js); weave/?test=<name>#simulate opens the test to play
    // examples/tests/<name>.test.json in it: its scene and lattice open, the probe knot is fastened and tied to its rope,
    // and Run plays the test
    const warn = (e) => { console.error(e); const el = m.$('st-msg'); if (el) { el.textContent = 'test: ' + (e.message || e); el.className = 'st dim warn'; } };
    import('./simulate-fasten.js').then((F) => F.mount(m)).catch(warn);   // Contact: single knots fixed or swivel
    import('./simulate-test.js').then((T) => { const panel = T.mount(m); if (panel && new URLSearchParams(m.WS.search || '').has('test')) return T.fromAddress(m, panel); }).catch(warn);
  },
  file: {
    open: [{ label: 'Open a scene or a lattice…', sub: 'a scene (.json) with its lattice (.stl, .obj), or a lattice alone', click: 'file-scene' },
      { label: 'Open values…', sub: 'the values of a test fit (.calibration.json), onto this scene', click: 'tf-values-file' }],
    exports: [
      { label: 'Scene', sub: 'JSON: material, loads, supports, solver settings', click: 'btn-save' },
      { label: 'Results', sub: 'JSON: displacements, forces, reactions', click: 'btn-export-results' },
      { label: 'Screenshot', sub: 'PNG of the view', click: 'btn-shot' },
      { label: 'Rhino file', sub: '.3dm with layers; its options are in Model option', click: 'btn-3dm' },
    ],
    option: 'what the scene holds, options of the Rhino export',
  },
  groups: [
    { id: 'weave', name: 'Weave', icon: 'knots', title: 'Weave: the laths on the lattice, over and under at the knots', sections: ['sec-weave'], bare: true, tools: [
      { icon: 're-seed', label: 'Regenerate', click: 'btn-regen' },
      { icon: 'flip', label: 'Flip knots', click: 'btn-flipmode', arm: true, title: 'click knots on the model to swap over and under' },
    ] },
    { id: 'material', name: 'Material', icon: 'material', title: 'Material and the section of a lath', sections: ['sec-material'], bare: true, tools: [
      { icon: 'material', label: 'Material', focus: 'nb-E' },
      { icon: 'section', label: 'Section', focus: 'nb-w', title: 'width and thickness of a lath' },
    ] },
    { id: 'contact', name: 'Contact', icon: 'friction', title: 'Contact at the knots: friction, strength', sections: ['sec-contact'], bare: true, tools: [
      { icon: 'friction', label: 'Friction', focus: 'sl-mu' },
      { icon: 'knots', label: 'Knots', focus: 'nb-str', title: 'the strength of the contact at a knot' },
    ] },
    { id: 'loads', name: 'Loads', icon: 'gravity', title: 'Loads: self-weight, distributed and point loads', sections: ['sec-loads'], bare: true, tools: [
      { icon: 'gravity', label: 'Gravity', click: 'ck-grav', on: checked('ck-grav') },
      { icon: 'point-load', label: 'Point load', focus: 'nb-lmag' },
    ] },
    { id: 'anchors', name: 'Supports', icon: 'support', title: 'Supports: where the weave is held, and the ground', sections: ['sec-anchors'], bare: true, tools: [
      { icon: 'support', label: 'Add support', click: 'btn-addanchor', title: 'a support for the selection' },
      { icon: 'ground', label: 'Ground', click: 'ck-floor', on: checked('ck-floor') },
    ] },
    { id: 'solver', name: 'Solver', icon: 'solver', title: 'Solver: backend, tolerance, damping', sections: ['sec-solve'], bare: true, tools: [
      { icon: 'solver', label: 'Solver', focus: 'nb-tol' },
      { icon: 'zero', label: 'Zero', click: 'btn-zero', title: 'the current state becomes the reference' },
    ] },
    { id: 'joints', name: 'Joints', icon: 'joints', title: 'Discretisation: the lath length, the overlap, where the joints go', sections: ['sec-disc'], bare: true, w: 330, tools: [] },
    { id: 'test', name: 'Test', icon: 'probe', title: 'Test: a physical test on a probe knot, and the fit of the values to it', sections: ['sec-testfit', 'sec-utm', 'sec-calib'], bare: true, w: 350, tools: [] },   // no tool row (Ji, 5 Dec). sec-utm and sec-calib: left out here, under All (prepare)
    { id: 'results', name: 'Results', icon: 'diagram', title: 'Results: the strands with their pieces, the joints with their moment', sections: ['sec-results'], bare: true, w: 340, tools: [
      { icon: 'diagram', label: 'Diagram', panel: 'display', focus: 'diag-chips' },
    ] },
  ],
  /** selecting in the view (shell/select.js). A click takes the frame of a lath at a crossing, as before; a drag is the
   *  window ("Box select…" is gone). With Material in front and lath groups on, clicks and windows take laths (A.ctx,
   *  read by the app's onPick). What the group in front can do with the selection is offered at the pointer. */
  select: {
    before(m) { const a = A(m); a.ctx = m.group && m.group.id === 'material' && a.scene && a.scene.hybrid.enabled ? 'laths' : null; },
    own: (m) => A(m).mode === 'box',
    box(m, rect, how) {
      const app = m.WS.app, a = A(m), st = a.model && a.model.st, v = app.view; if (!st) return;
      const kind = a.mode === 'laths' || a.mode === 'pieces' ? a.mode : a.mode === 'none' && a.ctx === 'laths' ? 'laths' : 'frames';
      if (kind === 'frames') { app.boxSelect(rect.x0, rect.y0, rect.x1, rect.y1, how === 'add', how === 'remove'); return; }
      const inside = v.nodesInRect(rect.x0, rect.y0, rect.x1, rect.y1, st.nodeFrameIds.values()), got = new Set();
      for (const [fk, nid] of st.nodeFrameIds) if (inside.has(nid)) { const f = app.fsplit(fk); got.add(kind === 'laths' ? f[0] : `${f[0]}:${v.pieceOfNode(nid)}`); }
      const cur = new Set(how === 'replace' ? [] : (kind === 'laths' ? a.lathSel : a.pieceSel));
      for (const k of got) { if (how === 'remove') cur.delete(k); else cur.add(k); }
      if (kind === 'laths') app.setLathSelection(cur); else app.setPieceSelection(cur);
      const noun = kind === 'laths' ? 'lath' : 'piece';
      app.status(`window: ${got.size} ${noun}${got.size === 1 ? '' : 's'} ${how === 'remove' ? 'taken off' : how === 'add' ? 'added' : 'selected'} · ${cur.size} selected`);
    },
    actions(m) {
      const app = m.WS.app, a = A(m), g = m.group ? m.group.id : '*'; if (!a.scene || a.mode !== 'none') return [];
      const btn = (icon, id, label, title) => { const b = m.$(id); return b && !b.disabled ? { icon, label: label || b.textContent.trim(), title, run: () => b.click() } : null; };
      if (a.ctx === 'laths') return a.lathSel.size + a.pieceSel.size ? [btn('material', 'btn-assign', '', 'the selected laths get the material and section of this group')] : [];
      const sel = a.selection, n = sel.length; if (!n) return [];
      const support = btn('support', 'btn-addanchor', `Add support (${n})`, 'a support at the selected knots, with the fixed directions ticked in Supports');
      const load = btn('point-load', 'btn-addload', `Add load (${n})`, 'a point load at the selected knots, with the vector and magnitude set in Loads');
      const follow = { icon: 'pick-knots', label: 'Follow in Monitor', title: 'the charts of the Monitor follow these knots', run: () => { m.panels.open('monitor'); m.$('btn-knotsel')?.click(); } };
      const probe = n === 1 ? { icon: 'probe', label: 'Probe here', title: 'the probe of the UTM test presses on this knot', run: () => {
        a.scene.utm.probe = { frame: [sel[0][0], sel[0][1]], axis: [+m.$('nb-ax').value, +m.$('nb-ay').value, +m.$('nb-az').value] }; a.probeTrace = []; app.refreshOverlays(); app.updateUtmReadout();
      } } : null;
      const flip = { icon: 'flip', label: n === 1 ? 'Flip over / under' : `Flip ${n} over / under`, title: 'swap which lath lies on top at these knots', run: () => {
        const flips = a.scene.weave.flip_knots.map(x => [x[0] | 0, x[1] | 0]), done = new Set();
        for (const f of sel) {
          const kn = a.topo.knotOf(f[0], f[1]); if (!kn || done.has(kn.edge)) continue; done.add(kn.edge);
          const i = flips.findIndex(x => x[0] === kn.a[0] && x[1] === kn.a[1]), j = flips.findIndex(x => x[0] === kn.b[0] && x[1] === kn.b[1]);
          if (i >= 0) flips.splice(i, 1); else if (j >= 0) flips.splice(j, 1); else flips.push([kn.a[0], kn.a[1]]);
        }
        a.scene.weave.flip_knots = flips; app.select([]); app.rebuildTopology({ keepCamera: true }); app.updateWeaveReadout();
        app.status(`${done.size} knot${done.size === 1 ? '' : 's'} flipped · ${flips.length} flip(s)`);
      } };
      if (g === 'weave') return [flip]; if (g === 'anchors') return [support]; if (g === 'loads') return [load];
      if (g === 'contact') return m.fasten ? m.fasten.actions(sel) : [];              // Fix, Swivel, Free: workspaces/simulate-fasten.js
      if (g === 'test') return [probe]; if (g === 'results') return [follow];
      if (g === '*') return [support, load, follow];
      return [];
    },
  },
  running: (m) => !!A(m).running,                                   // a solve in progress goes on (slowly) while another workspace is in front
  run: {
    buttons: [
      { main: true, icon: (m) => (A(m).running ? 'pause' : 'run'), title: 'run / pause the solver', click: 'btn-run' },
      { icon: 'step', title: 'step: advance the given number of iterations', click: 'btn-step' },
      { icon: 're-seed', title: 'reset: back to the woven geometry', click: 'btn-reset' },
      // Replay (Ji, 19 Dec): the test of the Test panel from its start, with the fitted values when there is a fit
      { icon: 'replay', title: 'replay: the test from its start, with the fitted values, against the UTM record', fn: (m) => m.testfit?.replay?.(), show: (m) => !!(m.testfit && (m.testfit.test || m.testfit.bundle)), off: (m) => !!(m.testfit && m.testfit.busy === 'open') },
    ],
    controls: ['wv-simrun'],                                         // made in prepare: iterations, max, Zero, Step
    /** what the app's status line showed: the iteration and the residual, then strands and knots */
    text: (m) => {
      const clean = (id) => (m.$(id)?.textContent || '').replace(/\s+/g, ' ').replace(/^[\s·]+|[\s·]+$/g, '');
      const run = clean('st-run').split(' · ').slice(1, 2).join(' · '), topo = clean('st-topo').split(' · ').slice(0, 2).join(' · ');
      return [run, topo].filter(Boolean).join(' · ');
    },
  },
  lattice: {
    begun: (m) => !!A(m).running || A(m).model?.st?.iteration > 0,   // a run was started
    current(m) {
      const a = A(m); if (!a.scene || !a.meshBytes || !a.mesh) return null;
      return { key: `${ident(a.meshBytes)}:${+cmPerUnit(a).toPrecision(7)}`, name: stem(a.meshName), sites: a.mesh.nV };
    },
    export(m) { const a = A(m); return { name: stem(a.meshName), fileName: a.meshName, bytes: a.meshBytes, scale: cmPerUnit(a) }; },
    /** before load: do the laths of the scene fit this lattice? A lath wider than half the lattice edge cannot be woven,
     *  and the solver chokes on it (every lath lies in every other). Then the shell asks: scale the lattice here so that
     *  the laths fit (a = 5 lath widths, the proportion Assemble draws), or open it as it is. */
    check(m, lat) {
      const a = A(m); if (!a.scene || !(lat.a > 0)) return null;
      const u = a.scene.units.length, w = +a.scene.section.width, aScene = lat.a * meshScale(lat, u);
      if (!(w > 0) || w <= 0.5 * aScene) return null;
      const n = (v) => +v.toPrecision(3);
      return { text: `has a lattice edge a of ${n(aScene)} ${u}${lat.scale > 0 ? '' : ' (the file gives no scale)'}; the laths of this scene are ${n(w)} ${u} wide, too wide to weave it. Its real size is set in Model or Assemble (File, Model option).`,
        fit: `Scale it here: a = ${n(5 * w)} ${u}` };
    },
    /** as the app does for a lattice opened without a scene (app.js · readFileList): the settings of the scene stay,
     *  whatever belongs to the strands of the earlier lattice goes; the size comes from the lattice's scale */
    load(m, lat, opts = {}) {
      const app = m.WS.app, a = app.A, name = safeName(lat.name);
      const sc = a.scene ? app.Scene.fromJSON(a.scene.toJSON(), name) : new app.Scene();
      sc.mesh = { path: lat.fileName, scale: opts.fit && lat.a > 0 ? 5 * sc.section.width / lat.a : meshScale(lat, sc.units.length) };
      // the ends of the laths: the overhang is a length of the scene (5 cm in the example dome, a sixth of its edge a). On a
      // lattice of another size it keeps that proportion to the edge a, or the laths stick out far past a small model (Ji, 6 Dec)
      const a0 = edgeA(a.mesh), a1 = lat.a > 0 ? lat.a * sc.mesh.scale : 0;
      if (sc.weave.overhang > 0 && a1 > 0) sc.weave.overhang = +(a0 > 0 ? sc.weave.overhang * a1 / a0 : Math.min(sc.weave.overhang, a1 / 6)).toPrecision(3);
      sc.weave.flip_knots = []; sc.joints = {}; sc.hybrid.pieces = {}; sc.hybrid.assign = {};
      sc.loads.point = []; sc.utm.probe = null;
      sc.floor = { enabled: false, z: null, mu: sc.floor.mu };
      sc.anchors = sc.anchors.filter(x => x.select && (x.select.type === 'all_start' || x.select.type === 'all_end'));
      if (!sc.anchors.length) { sc.addAnchor({ type: 'all_start' }, [1, 1, 1, 0, 0, 0], 'starts'); sc.addAnchor({ type: 'all_end' }, [1, 1, 1, 0, 0, 0], 'ends'); }
      sc.name = name;
      app.setScene(sc, lat.bytes, lat.fileName);
      const sel = m.$('sel-example'); if (sel) sel.value = '';
      app.status(`lattice ${lat.name} from ${lat.source ? lat.source[0].toUpperCase() + lat.source.slice(1) : 'a file'} · settings kept · supports at the strand ends`);
      if (opts.fit) return `Simulate shows the lattice scaled so that its edge a is ${+(5 * sc.section.width).toPrecision(3)} ${sc.units.length}, five lath widths. The shared lattice keeps its size: set the real one in Model or Assemble.`;
      return '';
    },
  },
};
