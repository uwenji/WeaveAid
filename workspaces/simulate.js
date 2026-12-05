// Simulate: WeaveSim as a workspace. The lattice as a woven structure of laths: loads, anchors, the solver, the Monitor.
// See workspaces/model.js for what a definition holds.
import { safeName } from '../shared/lattice.js';
import { optionPanel, rowOf, OPTION } from './common.js';

const A = (m) => m.WS.app.A;
const ids = new WeakMap(); let nId = 0;
const ident = (o) => { if (!ids.has(o)) ids.set(o, ++nId); return ids.get(o); };
const UNIT_CM = { mm: 0.1, cm: 1, m: 100 };                          // one length unit of the scene, in centimetres
const cmPerUnit = (a) => a.scene.mesh.scale * (UNIT_CM[a.scene.units.length] || 1);
/** model units → the scene's length unit: the lattice's scale (cm per model unit), or 1 when its file gives none */
const meshScale = (lat, unit) => (lat.scale > 0 ? lat.scale / (UNIT_CM[unit] || 1) : 1.0);
const stem = (s) => String(s || 'lattice').replace(/\.\w+$/, '');
const checked = (id) => (m) => !!m.$(id)?.checked;

export default {
  id: 'simulate', name: 'Simulate', icon: 'simulate', blurb: 'the woven structure under load',
  docs: [{ label: 'Theory', sub: 'the rod model, the contact at the knots', href: 'simulate/theory.html' }],
  panels: {
    setup: { el: 'panel', title: 'Setup', icon: 'setup', mode: 'left', w: 350 },
    display: { el: 'display', title: 'Display', icon: 'display', mode: 'right', w: 324, closed: true },
    monitor: { el: 'monitor', title: 'Monitor', icon: 'monitor', mode: 'right', w: 324, closed: 'narrow' },   // under Display, in the column below the navigation cube
    option: OPTION,
  },
  /** before the app starts: the File section becomes the Model option panel (what the scene holds, the options of the
   *  Rhino export); the example list, Open, Save and the exports are in the File menu */
  prepare(m) {
    optionPanel(m, 'sec-file', 'monitor', [rowOf(m, 'sel-example'), rowOf(m, 'file-scene')]); const b = m.$('btn-boxmode'); if (b) b.hidden = true;   // a drag is the window now (select below)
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
  file: {
    open: [{ label: 'Open a scene or a lattice…', sub: 'a scene (.json) with its lattice (.stl, .obj), or a lattice alone', click: 'file-scene' }],
    exports: [
      { label: 'Scene', sub: 'JSON: material, loads, anchors, solver settings', click: 'btn-save' },
      { label: 'Results', sub: 'JSON: displacements, forces, reactions', click: 'btn-export-results' },
      { label: 'Screenshot', sub: 'PNG of the view', click: 'btn-shot' },
      { label: 'Rhino file', sub: '.3dm with layers; its options are in Model option', click: 'btn-3dm' },
    ],
    option: 'what the scene holds, options of the Rhino export',
  },
  groups: [
    { id: 'weave', name: 'Weave', icon: 'knots', title: 'Weave: the laths on the lattice, over and under at the knots', sections: ['sec-weave'], tools: [
      { icon: 're-seed', label: 'Regenerate', click: 'btn-regen' },
      { icon: 'flip', label: 'Flip knots', click: 'btn-flipmode', arm: true, title: 'click knots on the model to swap over and under' },
    ] },
    { id: 'material', name: 'Material', icon: 'material', title: 'Units, material and the section of a lath', sections: ['sec-material'], tools: [
      { icon: 'material', label: 'Material', focus: 'nb-E' },
      { icon: 'section', label: 'Section', focus: 'nb-w', title: 'width and thickness of a lath' },
    ] },
    { id: 'contact', name: 'Contact', icon: 'friction', title: 'Contact at the knots: friction, strength', sections: ['sec-contact'], tools: [
      { icon: 'friction', label: 'Friction', focus: 'sl-mu' },
      { icon: 'knots', label: 'Knots', focus: 'nb-str', title: 'the strength of the contact at a knot' },
    ] },
    { id: 'loads', name: 'Loads', icon: 'gravity', title: 'Loads: self-weight, distributed and point loads', sections: ['sec-loads'], tools: [
      { icon: 'gravity', label: 'Gravity', click: 'ck-grav', on: checked('ck-grav') },
      { icon: 'point-load', label: 'Point load', focus: 'nb-lmag' },
    ] },
    { id: 'anchors', name: 'Anchors', icon: 'support', title: 'Anchors: supports, the ground', sections: ['sec-anchors'], tools: [
      { icon: 'support', label: 'Add support', click: 'btn-addanchor', title: 'an anchor for the selection' },
      { icon: 'ground', label: 'Ground', click: 'ck-floor', on: checked('ck-floor') },
    ] },
    { id: 'solver', name: 'Solver', icon: 'solver', title: 'Solver: backend, tolerance, damping', sections: ['sec-solve'], tools: [
      { icon: 'solver', label: 'Solver', focus: 'nb-tol' },
      { icon: 'zero', label: 'Zero', click: 'btn-zero', title: 'the current state becomes the reference' },
    ] },
    { id: 'joints', name: 'Joints', icon: 'joints', title: 'Discretisation: the stock length, where the joints go', sections: ['sec-disc'], tools: [
      { icon: 'stock-length', label: 'Stock length', focus: 'nb-dmax' },
      { icon: 'joints', label: 'Joint length', focus: 'nb-djoint' },
      { icon: 'suggest', label: 'Suggest', click: 'btn-disc-run', panel: 'monitor', title: 'place the joints (shown in the Monitor)' },
    ] },
    { id: 'test', name: 'Test', icon: 'probe', title: 'Test: a UTM test on a probe, calibration against measured tests', sections: ['sec-utm', 'sec-calib'], tools: [] },   // no tool row (Ji, 5 Dec): Pick probe is in the section
    { id: 'results', name: 'Results', icon: 'diagram', title: 'Results: colours, diagrams, knots', sections: [], tools: [
      { icon: 'colour-by', label: 'Colour by', panel: 'display', focus: 'sel-colour' },
      { icon: 'diagram', label: 'Diagram', panel: 'display', focus: 'diag-chips' },
      { icon: 'pick-knots', label: 'Pick knots', panel: 'monitor', click: 'btn-knotpick', arm: true },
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
      const support = btn('support', 'btn-addanchor', `Add support (${n})`, 'an anchor at the selected crossings, with the fixed directions ticked in Anchors');
      const load = btn('point-load', 'btn-addload', `Add load (${n})`, 'a point load at the selected crossings, with the vector and magnitude set in Loads');
      const follow = { icon: 'pick-knots', label: 'Follow in Monitor', title: 'the charts of the Monitor follow these crossings', run: () => { m.panels.open('monitor'); m.$('btn-knotsel')?.click(); } };
      const probe = n === 1 ? { icon: 'probe', label: 'Probe here', title: 'the probe of the UTM test presses on this crossing', run: () => {
        a.scene.utm.probe = { frame: [sel[0][0], sel[0][1]], axis: [+m.$('nb-ax').value, +m.$('nb-ay').value, +m.$('nb-az').value] }; a.probeTrace = []; app.refreshOverlays(); app.updateUtmReadout();
      } } : null;
      const flip = { icon: 'flip', label: n === 1 ? 'Flip over / under' : `Flip ${n} over / under`, title: 'swap which lath lies on top at these crossings', run: () => {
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
      sc.weave.flip_knots = []; sc.joints = {}; sc.hybrid.pieces = {}; sc.hybrid.assign = {};
      sc.loads.point = []; sc.utm.probe = null;
      sc.floor = { enabled: false, z: null, mu: sc.floor.mu };
      sc.anchors = sc.anchors.filter(x => x.select && (x.select.type === 'all_start' || x.select.type === 'all_end'));
      if (!sc.anchors.length) { sc.addAnchor({ type: 'all_start' }, [1, 1, 1, 0, 0, 0], 'starts'); sc.addAnchor({ type: 'all_end' }, [1, 1, 1, 0, 0, 0], 'ends'); }
      sc.name = name;
      app.setScene(sc, lat.bytes, lat.fileName);
      const sel = m.$('sel-example'); if (sel) sel.value = '';
      app.status(`lattice ${lat.name} from ${lat.source ? lat.source[0].toUpperCase() + lat.source.slice(1) : 'a file'}: the scene's settings kept, anchors at the strand ends`);
      if (opts.fit) return `Simulate shows the lattice scaled so that its edge a is ${+(5 * sc.section.width).toPrecision(3)} ${sc.units.length}, five lath widths. The shared lattice keeps its size: set the real one in Model or Assemble.`;
      return '';
    },
  },
};
