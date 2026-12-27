// Assemble: WeaveTogether as a workspace. The weaving plan of the lattice, step by step, on the History bar.
// See workspaces/model.js for what a definition holds.
import { writeOBJ, safeName } from '../shared/lattice.js';
import { examplesBase } from '../shared/examples.js';
import { optionPanel, rowOf, OPTION, windowTest, sub, leaveOut, drop, tipOf, switchRow } from './common.js';
import { mount as mountDisc, mountStrands } from '../shell/disc-panel.js';
import { assembleAdapter } from './disc-adapters.js';
import { assembleShape } from './shape-adapters.js';
import { remainLabels, barLines, wovenBars } from './assemble-lengths.js';
import { wovenOrder } from './assemble-woven.js';
import { landingURL } from '../shared/landing.js';
import { store } from '../shared/store.js';

const enc = new TextEncoder();
const S = (m) => m.WS.app.S;
const ids = new WeakMap(); let nId = 0;
const ident = (o) => { if (!ids.has(o)) ids.set(o, ++nId); return ids.get(o); };
/** the pattern cards in the style Ji drew for the hexagonal weave (5 Dec): three colours with a dark edge, one family of
 *  strips upright in a hexagon that stands on a corner; the card in use is blue with the picture in white */
const CARD = (id, on, dark) => ({ turn: Math.PI / 2, ground: null, frame: null, ends: true, line: 0.9, inlay: on ? '#ffffff' : '#c9a15a',
  family: on ? ['#ffffff', '#ffffff', '#ffffff'] : ['#459ad4', '#4ba986', '#e98e54'], edge: on ? '#2973c7' : dark ? '#f2f2f0' : '#212324' });

/** The scale that came with a lattice (the preset's, or the shared one's) belongs to it: another lattice that brings no scale
 *  of its own opens at 1 cm a unit, not at the snowman's 0.0868. A scale the user has set stays as it is */
function ownScale(m) {
  const q = m.scaleOf, s = S(m), A = m.WS.app; if (!q || s.raw === q.raw) return; m.scaleOf = null;
  if (Math.abs(s.scale / q.scale - 1) < 1e-6 && !(s.raw.meta?.scale > 0) && !A.MODELS.some((x) => x.id === s.caseId && x.scale > 0)) { m.$('nb-scale').value = 1; A.setScale(1); }
}
/** the landing preset (shared/landing.js): Assemble starts on the preset's lattice, as its Open does (app.js · openFile).
 *  The app has started on its own first case by then; the shell waits (busy) until the preset's lattice is in, so that
 *  this is the first lattice it sees. Not when the address names a case (…/#assemble:torus), nor when another
 *  workspace has shared a lattice already: Assemble takes that one, as before. */
async function landAt(m) {
  const L = m.landing && m.landing.assemble, A = m.WS.app; if (!L || !L.lattice || !A) return;
  const c = decodeURIComponent(m.WS.sub || '').split('/')[0];
  if ((c && (A.SYNTHETIC[c] || A.MODELS.some(x => x.id === c))) || (store.lattice && store.lattice.source !== 'assemble')) return;
  m.busy = true;
  try {
    const file = String(L.lattice).split('/').pop(), r = await fetch(landingURL(L.lattice)); if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d = A.parseMesh(file, await r.arrayBuffer()); if (!d.V.length || !d.F.length) throw new Error('no triangles in the file');
    d.meta.header = d.meta.name; d.meta.name = L.name || file.replace(/\.\w+$/, '');
    A.S.step = 0; A.S.caseId = '__file__';                            // (a pattern chosen later writes the address without a case: the next opening lands here again)
    const sc = L.scale > 0 ? L.scale : d.meta.scale; if (sc > 0) { A.S.scale = sc; A.saveSettings(); m.scaleOf = { raw: d, scale: sc }; }
    A.setLattice(d, d.meta.name);
  } catch (e) { console.warn(`weave: the landing lattice ${L.lattice} could not be opened`, e); }
  m.busy = false;
}

/** an (i) on a touch screen (15 Dec). The app shows the card of an (i) when the pointer comes onto it, and takes it away
 *  when the pointer leaves or at a click on the same (i). A tap is all of that at once (the browser sends the mouse's
 *  enter, the click, and in some browsers its leave), so the card never stood. Here a tap on an (i) opens its card and
 *  a second tap on it closes it, with the app's own show and hide (app.js · initTips: mouseenter, mouseleave); a tap
 *  beside it closes it as before. The mouse keeps the app's way. */
function tapTips(m) {
  const card = m.$('tipcard'); if (!card) return;
  let touch = false, shownFor = null, wasOpen = false;
  const info = (e) => (e.target && e.target.closest ? e.target.closest('.info') : null);
  const isInfo = (e) => !!(e.target && e.target.classList && e.target.classList.contains('info'));
  m.root.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') touch = false; }, true);
  m.root.addEventListener('pointerdown', (e) => { touch = e.pointerType === 'touch' || e.pointerType === 'pen'; const b = info(e); wasOpen = !!b && !card.hidden && shownFor === b; }, true);
  m.root.addEventListener('mouseenter', (e) => { if (isInfo(e)) shownFor = e.target; }, true);
  m.root.addEventListener('mouseleave', (e) => { if (touch && e.isTrusted && isInfo(e)) e.stopPropagation(); }, true);   // (the leave a tap ends with)
  m.root.addEventListener('click', (e) => {
    const b = info(e); if (!b || !touch) return;
    e.stopPropagation();                                                                    // (not the app's toggle: it would close what the tap has just opened)
    if (wasOpen) { b.dispatchEvent(new MouseEvent('mouseleave')); shownFor = null; } else b.dispatchEvent(new MouseEvent('mouseenter'));
  }, true);
}

export default {
  id: 'assemble', name: 'Assemble', icon: 'assemble', blurb: 'the weaving plan, step by step',
  docs: [{ label: 'Guide and method', sub: 'how to read the plan, how it is made', href: 'assemble/WeaveTogether-Method.html' }],
  panels: {
    // the view and the History bar come first here (Ji): Setup starts closed on small screens, a group on the rail opens it
    setup: { el: 'options', title: 'Setup', icon: 'setup', mode: 'left', w: 340, closed: 'narrow' },
    display: { el: 'wv-display', title: 'Display', icon: 'display', mode: 'right', w: 300, closed: true },
    option: OPTION,
  },
  /** before the app starts: its Display section becomes a panel of its own, and the three parts of 2 Discretization
   *  (material · plan · profile) are marked, so that a rail group can show one of them */
  prepare(m) {
    if (m.landing?.assemble) { try { const o = JSON.parse(m.WS.storage.getItem('sp.settings') || 'null'); if (o && o.scale) { delete o.scale; m.WS.storage.setItem('sp.settings', JSON.stringify(o)); } } catch (e) { /* none kept */ } }   // the preset sets the scale at every opening: the one kept from the last visit belongs to another lattice
    const sec = m.$('sec-display'), aside = document.createElement('aside'), body = document.createElement('div');
    aside.id = 'wv-display'; body.className = 'side-body wv-pad'; sec.classList.add('wv-solo'); sec.open = true;
    sec.addEventListener('toggle', () => { if (!sec.open) sec.open = true; });
    body.append(sec); aside.append(body); m.$('options').after(aside);
    let part = null;
    // the File section becomes the Model option panel (top of the model, scale, size); its example list and Open are in the File menu
    optionPanel(m, 'sec-file', 'wv-display', [rowOf(m, 'sel-case'), rowOf(m, 'file-obj')]);
    m.WS.remap = (rel) => (rel.startsWith('models/') ? new URL('lattices/' + rel.slice(7), examplesBase).href : null);   // the example lattices: weave/examples/lattices/
    for (const c of m.root.querySelectorAll('#sec-disc > .body > *')) { if (c.classList.contains('subhead')) part = c.textContent.trim().split(/\s+/)[0]; if (part) c.dataset.wvPart = part; }
    // ---- Discretisation, shared with Simulate (Ji, 5 Dec): the unified panel stands in place of the app's "material" part.
    // The app's own fields stay in the page, hidden: the panel's adapter sets them. The diagram goes into Check.
    const ad = m.disc = assembleAdapter(m), dbody = m.root.querySelector('#sec-disc > .body');
    if (dbody) {
      for (const c of [...dbody.children]) if (c.dataset.wvPart === 'material') { delete c.dataset.wvPart; drop(c); }   // (no part any more: a group's parts are shown and hidden by setGroup)
      const host = document.createElement('div'); host.dataset.wvPart = 'material'; dbody.prepend(host);
      const panel = m.discPanel = mountDisc(host, ad); m.syncs.push(() => panel.update());
    }
    const rl = m.$('ro-len'); if (rl) { const host = document.createElement('div'); rl.after(host); const map = mountStrands(host, ad); m.syncs.push(() => map.update()); }
    // ---- the panels as Ji drew them (5 Dec, WeaveAid/workspace-plan/panels/weave-panels-assemble.svg)
    // Pattern: a card for every pattern, one picture and its short name, the one in use blue; its options below
    m.WS.cardStyle = CARD;                                                                              // how the app paints the cards (tools/import_apps.py · PATCHES)
    leaveOut(m.root.querySelector('#sec-pat > .body > .subhead')); m.$('pat-opts')?.prepend(sub('option'));
    // Marker: a group of its own; the switch of its section head is a row here
    const mk = m.$('mk-switch'), mb = m.root.querySelector('#sec-mark > .body');
    if (mk && mb) mb.prepend(switchRow(m, 'Display', { title: mk.title, get: () => mk.getAttribute('aria-checked') === 'true', set: () => mk.click() }));
    // the play bar: "Direction"
    const hl = m.root.querySelector('#history .hrow.dir .hlabel'); if (hl) { const i = hl.querySelector('.info'); if (i) { hl.title = i.title.replace('the strip crossing there', 'the strip it meets there').replace(/crossing/g, 'knot'); i.remove(); } hl.textContent = 'Direction'; }
    // the numbers beside them say knots
    for (const e of [m.$('h-filter'), m.root.querySelector('#history .hspeed'), ...[...m.root.querySelectorAll('.subhead')].filter((h) => h.textContent.trim().startsWith('strips, after the cut')).map((h) => h.querySelector('.info'))]) if (e) e.title = e.title.replace(/crossing/g, 'knot');
    // Display: the lath side is a switch
    const ck = m.$('ck-flip'), rt = rowOf(m, 'sl-turn');
    if (ck && rt) { drop(ck.closest('.row')); rt.before(switchRow(m, 'flip the lath side', { title: ck.closest('label')?.title, get: () => ck.checked, set: () => ck.click() })); }
    // ---- the relaxed shape from Simulate (Ji, 7 Dec): a switch at the top of Display and a notice on the view. The plan,
    // the joints and the lengths are not touched: the view alone is drawn on the shape (workspaces/shape-adapters.js)
    const shape = m.shape = assembleShape(m); shape.mount(sec); m.syncs.push(() => shape.update());
    // ---- lengths, said where they are asked for (Ji, 9 Dec; workspaces/assemble-lengths.js): the remaining length of the lath
    // in hand as two labels on the view, with the tag "remain" among Display's layers, before "bounding box"; and in Check
    // the line of a bar under its chart once the bar is clicked or tapped (nothing hovers on an iPad or an iPhone)
    const remain = m.remain = remainLabels(m); remain.mount(); m.syncs.push(() => remain.update());
    m.barLines = barLines(m);
    // ---- Check, the colour of the bars (Ji, 15 Dec): woven at the step the History bar shows, a marked strip in its mark's
    // colour; the drop-down "colour" at the top of Lengths chooses woven (the default) or highlight (as it was)
    const bars = m.woven = wovenBars(m); bars.mount(); m.syncs.push(() => bars.update());
    // ---- Woven (Ji, 25 Dec): a cell woven earlier than the plan has it, clicked, goes into the History bar there; the later
    // cells keep their order (workspaces/assemble-woven.js)
    const order = m.order = wovenOrder(m); order.mount(); m.syncs.push(() => order.update());
    tapTips(m);
  },
  /** the cards carry the short name of the pattern; the labels of the remaining length follow the view from here on */
  ready(m) { for (const n of m.root.querySelectorAll('#pat-grid .pn')) n.textContent = n.textContent.replace(/ weave$/, ''); m.remain?.start(); m.woven?.start(); m.order?.start(); return landAt(m); },
  // the rail as Ji drew it (5 Dec): no tool rows, the controls are in the panel; Marker is a group of its own
  groups: [
    { id: 'pattern', name: 'Pattern', icon: 'pattern', title: 'Pattern: the weave pattern on the lattice and its centre', sections: ['sec-pat'], bare: true, w: 252, tools: [] },
    { id: 'disc', name: 'Discretise', icon: 'joints', title: 'Discretisation: the length limit of a strip, the joints', sections: ['sec-disc'], parts: { 'sec-disc': ['material'] }, bare: true, w: 330, tools: [] },
    { id: 'plan', name: 'Plan', icon: 'method', title: 'Plan: where the weaving starts, the method, the number of weavers', sections: ['sec-disc'], parts: { 'sec-disc': ['plan'] }, bare: true, w: 340, tools: [] },
    { id: 'profile', name: 'Profile', icon: 'profile', title: 'Profile: what the plan is scored on, and tuning it', sections: ['sec-disc'], parts: { 'sec-disc': ['profile'] }, bare: true, w: 340, tools: [] },
    { id: 'marker', name: 'Marker', icon: 'markers', title: 'Marker: reference marks on the model, a strip or the opening of a cell', sections: ['sec-mark'], bare: true, w: 330, tools: [] },
    { id: 'check', name: 'Check', icon: 'lengths', title: 'Check: the lengths of the strands and of the strips', sections: ['sec-len'], w: 340, tools: [] },
  ],
  file: {
    open: [{ label: 'Open a lattice…', sub: 'OBJ or STL, a triangle mesh: its vertices are the cells', shared: true }],
    exports: [
      { label: 'Weaving plan', sub: 'JSON: cells, strands, pieces and the steps', fn: (m) => m.WS.app.exportPlan(), off: (m) => !S(m).plan },
      { label: 'Strips', sub: 'CSV: every piece with its marks, over and under', fn: (m) => m.WS.app.exportTapes(), off: (m) => !S(m).plan },
    ],
    option: 'which axis is the top of the model, scale and size',
  },
  /** selecting in the view (shell/select.js). A click takes a strip, as before; a window takes the strips inside (the
   *  ones woven at the step shown). A click on a cell offers at the pointer what was behind "Pick start…", "Pick centre…"
   *  and "Add from the model…": start here, centre here, marker. */
  select: {
    actions(m, hit) {
      const s = S(m), app = m.WS.app, g = m.group ? m.group.id : '*'; if (!s.plan || s.picking || s.marking || s.pickingCentre) return [];
      const mark = (h, what) => ({ icon: 'markers', label: 'Marker', title: `mark this ${what} as a reference on the model, or take its mark off`, run: () => { app.setMarkShow(true); app.markAt(h); } });
      if (!hit) { const n = (s.selSet || []).length; return n ? [{ icon: 'lengths', label: `Lengths of ${n} strip${n === 1 ? '' : 's'}`, title: 'show them in the length charts', run: () => { m.setGroup('check'); m.panels.open('setup'); } }] : []; }
      if (hit.kind === 'lath') return [mark(hit, 'strip')];
      if (hit.kind !== 'cell') return [];
      const woven = [m.order && m.order.act(hit.cell)].filter(Boolean);   // first, whatever group is in front: the hands are on the weave
      // a cell can be marked whatever group is in front, as a strip can: with Setup closed nothing on the screen tells which
      // group that is (Ji, 25 Dec: cells of the torus could not be marked; Discretise and Profile offered nothing on a cell)
      if (hit.onSurface && !['pattern', 'plan', 'marker', 'check', '*'].includes(g)) return [...woven, mark({ kind: 'cell', cell: hit.cell }, 'cell')];
      const c = hit.cell, pat = app.PATTERNS[s.pattern], cs = s.w && s.w.pattern && s.w.pattern.centres ? s.w.pattern.centres : [];
      const start = { icon: 'starts', label: 'Start here', title: 'the weaving starts at this cell', run: () => app.pickCell(c, false) };
      const centre = pat && pat.centres ? { icon: 'manual-centre', label: cs.includes(c) && pat.centres !== 'one' ? 'Remove centre' : 'Centre here', title: 'the pattern is woven round this cell', run: () => app.toggleCentre(c) } : null;
      const list = [start, centre, mark({ kind: 'cell', cell: c }, 'cell')];
      if (g === 'pattern') list.unshift(...list.splice(1, 1)); else if (g === 'marker') list.unshift(...list.splice(2, 1));
      return [...woven, ...list];
    },
    box(m, rect, how) {
      const s = S(m), app = m.WS.app, v = app.view; if (!s.plan || !v || !v.layers) return;
      const us = v.u.uStep.value, mode = v.u.uDeactive.value, got = new Set();
      for (const o of [v.layers.laths, v.layers.hang]) {
        if (!o || !o.visible || !o.userData.facePiece) continue;
        const g = o.geometry, ix = g.index.array, P = g.attributes.position.array, A = g.attributes, fp = o.userData.facePiece, hang = o === v.layers.hang;
        o.updateMatrixWorld(); const inside = windowTest(v, rect, o.matrixWorld);
        for (let f = 0; f < fp.length; f++) {
          const i = ix[3 * f], s0 = A.s0.array[i], s1 = A.s1.array[i];
          if (hang ? (mode !== 1 || us < s0 || us >= s1) : (us < A.sIn.array[i] || us >= s1 || (mode === 2 && us < s0) || (mode === 1 && us < A.wIn.array[i]))) continue;   // not woven at the step shown (view.js · pick)
          if (got.has(fp[f])) continue;
          for (let k = 0; k < 3; k++) { const j = 3 * ix[3 * f + k]; if (inside(P[j], P[j + 1], P[j + 2])) { got.add(fp[f]); break; } }
        }
      }
      const cur = new Set(how === 'replace' ? [] : (s.selSet && s.selSet.length ? s.selSet : s.selPiece >= 0 ? [s.selPiece] : []));
      for (const id of got) { if (how === 'remove') cur.delete(id); else cur.add(id); }
      app.setLengthSel([...cur]);
      app.status(`window: ${got.size} strip${got.size === 1 ? '' : 's'} ${how === 'remove' ? 'taken off' : how === 'add' ? 'added' : 'selected'}${how === 'replace' ? '' : ' · ' + cur.size + ' selected'}`);
    },
  },
  /** the History bar is the play bar here; the numbers of the app's status line stand at its end, without the file name (it is on the lattice chip) */
  run: { host: '#history .hside', text: (m) => (m.$('st-model')?.textContent || '').replace(/\s+/g, ' ').split(' · ').slice(1).join(' · ') },
  lattice: {
    begun: (m) => m.WS.app.history?.k > 0,                          // a step of the assembly was made
    current(m) {
      const s = S(m); if (!s.raw || !s.raw.V) return null; ownScale(m);
      return { key: `${ident(s.raw)}:${+(+s.scale).toPrecision(7)}`, name: s.name || s.raw.meta?.name || 'lattice', sites: s.raw.V.length / 3 };
    },
    export(m) {
      const s = S(m), name = s.name || s.raw.meta?.name || 'lattice';
      return { name, fileName: safeName(name) + '.obj', bytes: enc.encode(writeOBJ({ name, V: s.raw.V, F: s.raw.F, a: s.raw.meta?.a, scale: s.scale })), a: s.raw.meta?.a, scale: s.scale };
    },
    /** as the app's own Open does (app.js · openFile): parse, take the scale of the file, set the lattice */
    load(m, lat) {
      const A = m.WS.app, d = A.parseMesh(lat.fileName, lat.bytes);
      if (!d.V.length || !d.F.length) throw new Error('no triangles in the file');
      d.meta.header = d.meta.name; d.meta.name = lat.name; if (lat.a > 0 && !d.meta.a) d.meta.a = lat.a;
      A.S.step = 0;
      const sc = lat.scale > 0 ? lat.scale : d.meta.scale; if (sc > 0) { A.S.scale = sc; A.saveSettings(); m.scaleOf = { raw: d, scale: sc }; }
      A.setLattice(d, d.meta.name);
      const sel = m.$('sel-case'); if (sel && [...sel.options].some(o => o.value === '__file__')) sel.value = '__file__';
      A.status(`lattice ${lat.name} from ${lat.source ? lat.source[0].toUpperCase() + lat.source.slice(1) : 'a file'}`);
    },
  },
};
