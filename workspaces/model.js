// Model: TryTriWeave as a workspace. It makes the lattice.
//
// What the shell needs to know about the app (model/, brought in by tools/import_apps.py):
//   panels   which of its sidebars become floating panels
//   groups   the buttons of the tool rail: each shows its tools and the sections of the app that belong to it
//   run      the run pill on the view
//   lattice  the hand-over: current() says which lattice the app holds now, growing() whether it is complete, export()
//            writes it as a file
// Tools point at the app's own controls by id (click), or at a field to go to (focus); the app does the work.
import { fingerprint, safeName } from '../shared/lattice.js';
import { examples, examplesBase } from '../shared/examples.js';
import { landingURL } from '../shared/landing.js';
import { readyHead, readyArrays, openReady, thenAsBefore } from '../shared/ready.js';
import { optionPanel, rowOf, OPTION, windowTest, sub, leaveOut, drop, relabel, tipOf, switchRow } from './common.js';
import { movePair } from './model-move-panel.js';

const enc = new TextEncoder();
const S = (m) => m.WS.app.S;
const chip = (m, mode) => m.root.querySelector(`#seed-mode [data-mode="${mode}"]`);
/** singularity method: 'local' (a centre picked by hand) or the global rotation field with one of its size fields */
/** the app starts with its cones 'greedy' while the list says 'uniform': so the app is asked, not the list, and told before the
 *  chip starts it, or the first click on Uniform field would run From curvature */
const method = (m, mode, cones) => {
  const s = m.$('sel-cones'), c = chip(m, mode); if (cones && s && (s.value !== cones || S(m)?.coneMode !== cones)) { s.value = cones; s.dispatchEvent(new Event('change', { bubbles: true })); }
  if (c && !c.classList.contains('on')) c.click();
};
const isMethod = (m, mode, cones) => !!chip(m, mode)?.classList.contains('on') && (!cones || S(m)?.coneMode === cones);
const frozen = (m) => !!S(m).frozen;
const edit = (tool, iconName, label, title) => ({ icon: iconName, label, title, sel: `#tool-chips [data-tool="${tool}"]`, off: (m) => !frozen(m), arm: true });
const tick = (id, iconName, label) => ({ icon: iconName, label, check: id, fn: (m) => m.$(id).click(), on: (m) => m.$(id).checked });

/** the panels as Ji drew them (5 Dec, WeaveAid/workspace-plan/panels/weave-panels-model.svg). The app's controls are
 *  moved into the drawn order and relabelled; what the drawing leaves out is hidden in its group and stays under "All". */
function arrange(m) {
  const q = (sel) => m.root.querySelector(sel);
  // Density: "edge length a:" over its slider, the sites, one line of numbers, the carrier steps, the correction
  const rA = rowOf(m, 'sl-a'), rS = rowOf(m, 'nb-sites'), rQ = rowOf(m, 'cb-disp'), rC = m.$('refine-chips')?.closest('.row');
  if (rA && rS && rQ && rC) {
    rA.classList.add('wv-stack'); relabel(rA.querySelector('label'), 'edge length a:');
    relabel(rS.querySelector('label'), '≈'); rS.querySelector('label').title = 'the number of sites'; leaveOut(m.$('ro-acm'), m.$('ro-q0'));
    const ro = document.createElement('div'); ro.className = 'readout wv-d'; rS.after(ro);
    const num = () => { const v = +m.$('nb-a').value * S(m).scale, a = v > 0 ? `${+v.toPrecision(4)} cm` : '—', t = `${m.$('ro-q0').textContent} · length = ${a}`; if (ro.textContent !== t) ro.textContent = t; };
    m.syncs.push(num);
    const ci = rC.querySelector('label .info'), st = m.$('i-density'); leaveOut(rC.querySelector('label')); if (ci) m.$('refine-chips').title = ci.title;
    if (st) rC.append(st);                                                                            // the mark that turns green when the carrier resolves a
    rQ.prepend(m.$('cb-disp')); tipOf(rQ.querySelector('.info'), rQ.querySelector('label')); rQ.classList.add('wv-ck');
    rC.after(rQ);
  }
  // Singular: the method is the tool on top; under it only what that method needs
  const lb = m.$('local-block');
  if (lb) {
    leaveOut(m.$('seed-mode')?.closest('.row'), lb.querySelector('.hint'), rowOf(m, 'btn-rosy'), rowOf(m, 'sel-cones'));
    lb.prepend(rowOf(m, 'btn-detected'));
    for (const id of ['ck-cone-flat', 'ck-mbo']) { const r = rowOf(m, id); tipOf(r?.querySelector('.info'), r?.querySelector('label')); }
  }
  // Edit, before the freeze: three switches for the heal. After it (Post Edit): export, undo, unfreeze, smooth, the click tools
  const heal = m.$('heal-block'), sm = m.$('smooth-block');
  if (heal && sm) {
    for (const r of [...heal.children]) leaveOut(r);
    const T = (id) => m.$(id)?.closest('label')?.title || '';
    heal.prepend(sub('option'), m.toolset([{ ...tick('ck-heal-glide', 'glide', 'glide'), title: T('ck-heal-glide') }, { ...tick('ck-heal-climb', 'lone', 'lone'), title: T('ck-heal-climb') }, { ...tick('ck-heal-pin', 'pin', 'pin'), title: T('ck-heal-pin') }], 'wv-big'));
    leaveOut(m.$('btn-freeze')?.closest('.row'), m.$('tool-row'), m.$('btn-undo')?.closest('.row'), m.$('ro-frozen'));
    const rs = rowOf(m, 'sl-smooth'); rs?.classList.add('wv-stack');
    relabel(m.$('ck-smooth-sing')?.closest('label'), 'hold singular'); relabel(m.$('ck-heal-climb')?.closest('label'), 'lone 5 · 7');
    sm.prepend(m.toolset([
      { icon: 'export', label: 'Export', click: 'btn-export-frozen', title: 'the frozen lattice as an OBJ file' },
      { icon: 'undo', label: 'Undo', click: 'btn-undo', title: 'take back the last edit' },
      { icon: 'unfreeze', label: 'Unfreeze', title: 'back to the field: the lattice can grow and heal again', fn: (mm, btn) => { const F = S(mm).frozen; if (!F) return; if (F.edits) mm.popup(btn, [{ label: `Drop ${F.edits} edit${F.edits > 1 ? 's' : ''}?`, run: () => mm.WS.app.unfreeze() }]); else mm.WS.app.unfreeze(); } },
    ], 'wv-in'));
    sm.append(sub('click on model'), m.toolset([
      edit('heal', 'heal', 'Heal', 'click a 5 or a 7: its cluster goes down to its net charge'),
      edit('patch', 'patch', 'Patch', 'click at the rim: a missing triangle is filled'),
      edit('rim', 'to-rim', 'To rim', 'click a 5 or a 7: it is walked to the nearest rim'),
      edit('split', 'split', 'Split', 'click a site: it becomes two'),
      edit('flip', 'flip', 'Flip', 'click an edge: it turns to the other diagonal'),
      edit('collapse', 'collapse', 'Collapse', 'click an edge: its two sites become one'),
    ], 'wv-in'), sub('auto'), m.toolset([
      { icon: 'patch', label: 'Patch rim', click: 'btn-patch-rim', title: m.$('btn-patch-rim')?.title },
      { icon: 'heal', label: 'Heal all', click: 'btn-heal-all', title: m.$('btn-heal-all')?.title },
    ], 'wv-in'));
    m.pair = movePair(m); sm.after(m.pair.card); m.syncs.push(m.pair.sync);                        // Move pair: its card takes the place of these while the tool is on
  }
  // Display: layers, what the surface shows, the laths, the normal as a switch (over / under stays on: no option)
  const db = q('#display > .body');
  if (db) {
    const probe = q('#chips [data-layer="probe"]'); if (probe) probe.textContent = 'ref edge';
    const rc = rowOf(m, 'sel-carrier'), rl = rowOf(m, 'sel-lathcol'), side = m.$('side-chips')?.closest('.row');
    relabel(rc?.querySelector('label'), 'surface shows'); drop(m.$('ck-overunder')?.closest('label'), side);
    const flip = switchRow(m, 'flip input normal', { title: 'the side of the surface the laths lie on', get: () => !!q('#side-chips [data-side="-1"]')?.classList.contains('on'), set: (on) => q(`#side-chips [data-side="${on ? -1 : 1}"]`)?.click() });
    for (const e of [sub('layers'), m.$('chips'), m.$('row-orient'), m.$('row-strain'), m.$('ro-direction'), rc, m.$('row-carrier-alpha'), m.$('row-stripe-alpha'), m.$('ro-carrier-view'),
      sub('laths'), rowOf(m, 'sl-lathw'), rowOf(m, 'sl-latht'), rl, flip, side, rowOf(m, 'sl-turn'), m.$('valence-chips')?.closest('.row'), m.$('ro-strands')]) if (e) db.append(e);
  }
}

/** The scale of the preset (or of the tutorial's snowman) belongs to that surface: another surface opens at scale 1, and it
 *  comes back with its own scale. A scale the user has set stays as it is. m.scaleOf = { surface, scale, else } */
function ownScale(m) {
  const q = m.scaleOf, s = S(m); if (!q || !s || !s.carrier || s.carrier === q.seen) return; q.seen = s.carrier;
  const is = (v) => Math.abs(s.scale / v - 1) < 1e-6, here = s.carrier.name === q.surface, e = m.$('nb-scale');
  if (e && is(here ? q.else : q.scale)) { e.value = here ? q.scale : q.else; e.dispatchEvent(new Event('change', { bubbles: true })); }
}

/** the preset's lattice, ready (shared/ready.js): Model opens complete, not at its first site. Only while nothing was touched:
 *  the surface and its edge length a are still those the page opened with */
async function landReady(m) {
  const L = m.landing && m.landing.model, s = S(m); if (!L || !L.grown || (m.WS.sub && m.WS.sub !== L.surface)) return;
  const until = async (f, ms) => { for (let t = 0; t < ms; t += 50) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 50)); } return null; };
  const head = await readyHead(landingURL(L.grown)); if (!head || !(await until(() => s.carrier && s.solver, 60000)) || s.carrier.name !== head.surface) return;
  const now = () => [s.a, s.valence, s.centre, s.seedMode, s.seedR, s.seedKind, s.seedPhi, s.carrier.n].join(), was = now(), c = s.carrier; if (!(await readyArrays(head, ['field']))) return;
  if (s.carrier === c && now() === was && !s.frozen && !s.seedPending) await openReady(m, head, until);
}
/** the landing preset (shared/landing.js): Model starts on its surface with its top and scale. The app reads the surface
 *  from its address and the top and the scale from the settings it keeps, so they are put there before it starts. An
 *  address that names another surface (…/#model:Bunny) keeps the app's own settings. */
function landAt(m) {
  const L = m.landing && m.landing.model, sub = m.WS.sub; if (!L) return;
  if (sub && sub !== L.surface) { if (L.scale > 0 && +m.WS.storage.getItem('localsh-scale') === L.scale) m.WS.storage.setItem('localsh-scale', '1'); return; }   // the preset's scale, kept from an earlier visit
  if (L.surface) m.WS.sub = L.surface;
  if (L.scale > 0) { m.WS.storage.setItem('localsh-scale', String(L.scale)); if (L.surface) m.scaleOf = { surface: L.surface, scale: L.scale, else: 1 }; }
  if (L.top) { let o = null; try { o = JSON.parse(m.WS.storage.getItem('localsh-import') || 'null'); } catch (e) { /* none */ } m.WS.storage.setItem('localsh-import', JSON.stringify({ ...(o || {}), up: String(L.top).toLowerCase() })); }
}

export default {
  id: 'model', name: 'Model', icon: 'model', blurb: 'grow the lattice on a surface, edit it',
  docs: [{ label: 'The lattice equations', sub: 'how Model grows a lattice', href: 'model/Tri-Weave-Lattice-Equations.html' }],
  /** before the app starts. The growth chart was a strip fixed on top of the Setup: it becomes a section that folds like
   *  the others (Ji, 3 Dec). The File section becomes the Model option panel; opening, the examples and the export are
   *  in the File menu. The example surfaces come from weave/examples/surfaces/: only those whose file is there. */
  async prepare(m) {
    landAt(m);
    const g = m.$('growth'), secs = m.$('sections');
    if (g && secs) {
      const d = document.createElement('details'); d.className = 'sec'; d.id = 'sec-growth'; d.open = true;
      d.innerHTML = '<summary><span class="chev"></span><h2>Growth</h2><span class="sum">peaks against the step</span></summary><div class="body"></div>';
      secs.prepend(d); d.lastElementChild.append(g);
    }
    optionPanel(m, 'sec-surface', 'display', [rowOf(m, 'sel-zoo'), m.$('file-stl')?.closest('label'), m.$('btn-export'), m.root.querySelector('#sec-surface .row > .hint:only-child')?.parentElement]);
    arrange(m);
    // Model option as in Assemble and Simulate (Ji, 6 Dec): top of the model, scale, size, the lattice edge a; the
    // settings of the remesh are a fold of their own below them (they held the scale before)
    const io = m.$('import-opts'), up = m.$('sel-imp-up');
    if (io) {
      const sh = [...io.children].find(c => c.classList.contains('subhead') && /scale/i.test(c.textContent)), move = [];
      for (let c = sh; c; c = c.nextElementSibling) move.push(c);
      io.before(...move); io.open = false;
    }
    if (up) { relabel(m.root.querySelector('label[for="sel-imp-up"]'), 'top of the model'); for (const o of up.options) o.textContent = (o.value[0] === '-' ? '−' : '+') + o.value.slice(1).toUpperCase(); const ord = ['+Z', '−Z', '+Y', '−Y', '+X', '−X']; [...up.options].sort((p, q) => ord.indexOf(p.textContent) - ord.indexOf(q.textContent)).forEach((o) => up.appendChild(o)); }   // the same order as in Assemble; moving an option keeps the one that is chosen
    const prog = m.$('import-prog'); if (prog) new MutationObserver(() => { if (!prog.hidden) m.panels?.open('option'); }).observe(prog, { attributes: true, attributeFilter: ['hidden'] });   // a mesh being remeshed: its progress is in that panel
    const ex = (await examples()).surfaces; if (!ex.length) return;                                    // no examples folder: the app reads its own list
    const list = URL.createObjectURL(new Blob([JSON.stringify(ex.map(({ url, preview, ...x }) => x))], { type: 'application/json' }));
    m.WS.remap = (rel) => (rel === 'manifest.json' ? list : rel.startsWith('../../web/surfaces/') ? new URL(rel.slice(10), examplesBase).href : null);
  },
  file: {
    open: [
      { label: 'Open a surface…', sub: 'a mesh (STL, OBJ, PLY, OFF): remeshed here, then a lattice grows on it', click: 'file-stl' },
      { label: 'Open a lattice…', sub: 'OBJ or STL, a triangle mesh: it opens in Assemble', shared: true },
    ],
    exports: [
      { label: 'Surface as a carrier file', sub: '.lshc, after a mesh was opened: next time it loads without remeshing', click: 'btn-lshc', off: (m) => m.$('btn-lshc')?.hidden !== false },
    ],
    option: 'up axis of an opened mesh, import options, scale and size',
  },
  panels: {
    setup: { el: 'panel', title: 'Setup', icon: 'setup', mode: 'left', w: 360 },
    display: { el: 'display', title: 'Display', icon: 'display', mode: 'right', w: 292, closed: true },   // opened by its button under the navigation cube
    option: OPTION,
  },
  // the rail in Ji's order (5 Dec): Density, Singular, Edit, Formation. bare = no section head, side = tools in a column
  groups: [
    { id: 'density', name: 'Density', icon: 'edge-a', title: 'Density: the lattice edge a, the number of sites', sections: ['sec-density'], side: true, bare: true, w: 300, tools: [
      { icon: 'edge-a', label: 'Edge', focus: 'sl-a', title: 'the lattice edge a' },
      { icon: 'sites', label: 'Sites', focus: 'nb-sites', title: 'the number of sites' },
      { icon: 'lattice', label: 'Carrier', focus: 'refine-chips', title: 'how finely the surface is meshed under the lattice' },
    ] },
    { id: 'sing', name: 'Singular', icon: 'singular', title: 'Singularity: where the 5s and 7s come from', sections: ['sec-sing'], bare: true, w: 356, tools: [
      { icon: 'uniform-field', label: 'Uniform field', title: 'a global rotation field, uniform a', fn: (m) => method(m, 'global', 'uniform'), on: (m) => isMethod(m, 'global', 'uniform') },
      { icon: 'from-curvature', label: 'From curvature', title: 'a global rotation field, cones from the curvature', fn: (m) => method(m, 'global', 'greedy'), on: (m) => isMethod(m, 'global', 'greedy') },
      { icon: 'manual-centre', label: 'Local centre', title: 'one centre, picked on the surface, with a valence', fn: (m) => method(m, 'local'), on: (m) => isMethod(m, 'local') },
    ] },
    { id: 'edit', name: 'Edit', icon: 'heal', title: 'Edit: heal the lattice in the field; Post Edit freezes it, then sites and edges are edited', sections: ['sec-edit'], bare: true, w: 244, tools: [
      { icon: 'heal', label: 'Heal pairs', click: 'btn-heal', title: 'heal 5-7 pairs in the field', off: (m) => frozen(m) || m.$('btn-heal').disabled },
      { icon: 'post-edit', label: 'Post Edit', title: 'freeze the lattice: its sites leave the field and can be edited', fn: (m) => { if (!frozen(m)) m.$('btn-freeze').click(); else if (m.pair?.on()) m.WS.app.api.setTool(null); }, on: (m) => frozen(m) && !m.pair?.on(), off: (m) => !frozen(m) && m.$('btn-freeze').disabled },
      { icon: 'move-pair', label: 'Move pair', title: 'two singular sites step one edge on, together, or a 5 or a 7 alone: fewer laths that cross themselves, less twist. Freezes the lattice first, as Post Edit does', fn: (m) => m.pair?.toggle(), on: (m) => !!m.pair?.on(), off: (m) => !m.pair || (!frozen(m) && m.$('btn-freeze').disabled) },
    ] },
    { id: 'grow', name: 'Formation', icon: 'formation', title: 'Formation: watch the growth, set the pattern parameters', sections: ['sec-growth', 'sec-solve'], w: 356, tools: [] },   // run, more steps and re-seed are on the play bar only
  ],
  /** selecting in the view (shell/select.js). A click takes a lath or a site, as before. With Singular in front, a click
   *  on the surface offers "Centre here" at the pointer (no "Pick centre on surface…" first). Model has one lath or one
   *  site selected at a time, so the window only counts what is inside. */
  select: {
    actions(m, hit) {
      const s = S(m), app = m.WS.app; if (!hit || s.tool || s.armPick || s.frozen || !s.carrier) return [];
      if (m.group && m.group.id !== 'sing') return [];
      if (hit.kind !== 'carrier' && hit.kind !== 'vertex') return [];
      const v = hit.kind === 'carrier' ? hit.vertex : (s.lat ? s.lat.peaks[hit.peak] : -1), idx = v >= 0 ? v : app.nearestCarrierVertex(hit.point);
      if (idx < 0) return [];
      return [{ icon: 'manual-centre', label: 'Centre here', title: 'the centre of the seed goes to this point of the surface', run: () => { if (s.seedMode === 'global') method(m, 'local'); app.setCentre(idx, 'picked'); } }];
    },
    box(m, rect) {
      const s = S(m), lat = s.lat, v = m.WS.app.view; if (!lat || !lat.P) return;
      const inside = windowTest(v, rect), P = lat.P, n = P.length / 3; let k = 0; const val = {};
      for (let i = 0; i < n; i++) if (inside(P[3 * i], P[3 * i + 1], P[3 * i + 2])) { k++; const q = lat.valence ? lat.valence[i] : 6; if (q !== 6 && (!lat.interior || lat.interior[i])) val[q] = (val[q] || 0) + 1; }
      const sing = Object.entries(val).map(([q, c]) => `${c} × ${q}`).join(', ');
      m.WS.app.setStatus(`window: ${k} site${k === 1 ? '' : 's'}${sing ? ' · singular ' + sing : ' · no singular site'}`);
    },
  },
  ready(m) { m.syncs.push(() => ownScale(m)); landReady(m).catch((e) => console.warn('weave: the ready lattice', e)); },
  running: (m) => !!S(m).playing,                                   // a formation in progress goes on (slowly) while another workspace is in front
  run: {
    buttons: [
      { main: true, icon: (m) => (S(m).playing ? 'pause' : 'run'), title: 'run / pause the formation', click: 'btn-run' },
      { icon: 'step', title: 'run a further batch of steps', click: 'btn-plus' },
      { icon: 're-seed', title: 're-seed: start again from the seed', click: 'btn-reseed' },
    ],
    controls: ['row-steps', 'row-limits'],                         // the steps slider and max steps: on the play bar, not in the panel
    /** the numbers the app's status line showed (sites, singular, edge average); the step is on the slider beside it */
    text: (m) => { const s = S(m), t = (m.$('st-lat')?.textContent || '').replace(/^[\s·]+/, '').replace(/\bvertices\b/, 'sites').replace(/\bedge avg\b/, 'edge').replace(/\s*·\s*frozen\s*$/, ''); const at = s.frozen ? 'frozen' : s.solver ? `step ${Number(s.solver.steps).toLocaleString('en-US').replace(/,/g, ' ')}` : ''; return [at, t].filter(Boolean).join(' · '); },
  },
  lattice: {
    /** the lattice Model holds: the triangulation read out of the field, or the frozen one */
    current(m) {
      const s = S(m), lat = s.lat; if (!lat || !lat.tris || !lat.tris.length || !s.carrier) return null;
      return { key: `${fingerprint(lat.P, lat.tris)}:${+s.scale.toPrecision(7)}`, name: s.carrier.name, sites: lat.P.length / 3, triangles: lat.tris.length / 3, frozen: !!s.frozen };
    },
    /** is it on its way still? → { sites, expected } while it grows, else null: the growth has come to its step limit, the
     *  lattice closes over the whole surface (every edge between two triangles) and 300 steps have brought no new site, or, on
     *  a surface with a rim, 1000 steps have */
    growing(m) {
      const s = S(m), l = s.lat; if (!s.solver || !s.carrier || s.frozen) return null; if (s.seedPending || s.healing || s.opening) return { name: s.carrier.name, sites: 0 };
      if (!(s.playing || s.pumping || s.solver.steps < Math.min(s.target, s.maxSteps))) return null;
      const n = l ? l.P.length / 3 : 0, h = s.history, c = s.carrier.chi;
      const still = (k) => h.length > k && h.slice(-k - 1).every((x) => x[1] === n);                  // no new site for k × 100 steps
      if (l && l.tris.length / 3 === 2 * (n - c) && l.interior && Array.prototype.every.call(l.interior, Boolean) && still(3)) return null;
      if (n > 6 && still(10)) return null;
      return { name: s.carrier.name, sites: n };
    },
    /** the run is over: it has come to the step it was meant to */
    over(m) { const s = S(m); return !s.solver || !!s.frozen || !(s.seedPending || s.healing || s.opening || s.playing || s.pumping || s.solver.steps < Math.min(s.target, s.maxSteps)); },
    /** it stays as it is now; the next lattice grows as far as this one was meant to */
    stop(m) { const s = S(m); if (s.playing) m.$('btn-run').click(); if (s.solver && s.target > s.solver.steps) { const meant = s.target; s.target = Math.max(1, s.solver.steps); thenAsBefore(s, meant); for (const id of ['sl-steps', 'out-steps']) if (m.$(id)) m.$(id).value = s.target; } },
    /** as the app's own Export lattice writes it (app.js · exportLattice): the first line carries a and the scale */
    export(m) {
      const s = S(m), lat = s.lat, c = s.carrier, F = s.frozen; if (!lat || !lat.tris.length) return null;
      const lines = [`# LocalSH ${c.name}: valence ${s.valence} seed, a = ${s.a.toFixed(4)}, ${F ? F.step : s.solver.steps} steps, r = ${s.r}, b = ${s.b}, sum(6-n) interior = ${s.summary ? s.summary.charge : 0}, scale = ${+s.scale.toPrecision(7)} cm/unit`];
      const P = lat.P, T = lat.tris, n = P.length / 3;
      for (let i = 0; i < n; i++) lines.push(`v ${P[3 * i].toFixed(6)} ${P[3 * i + 1].toFixed(6)} ${P[3 * i + 2].toFixed(6)}`);
      for (let t = 0; t < T.length / 3; t++) lines.push(`f ${T[3 * t] + 1} ${T[3 * t + 1] + 1} ${T[3 * t + 2] + 1}`);
      if (s.summary && lat.valence) for (const i of s.summary.singular) lines.push(`# singular ${i}: valence ${lat.valence[i]} charge ${6 - lat.valence[i]}`);
      if (F) lines.push(`# frozen at step ${F.step}`);
      return { name: c.name, fileName: `${safeName(c.name)}_v${s.valence}_${n}v${F ? '_frozen' : ''}.obj`, bytes: enc.encode(lines.join('\n') + '\n'), a: s.a, scale: s.scale };
    },
    load: null,                                                      // not yet: Model cannot take a lattice as a frozen lattice (readme.html · not in this version)
  },
};
