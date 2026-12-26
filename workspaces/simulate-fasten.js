// Simulate · Contact: single knots fastened (Ji, 19 Dec 2026: "a fixed (no slide, no rotation), swivel (no slide, allow
// rotation) … at Contact, and as the method select anchor/load, and keep all lock knots").
//
//   fixed     the two laths can neither slide nor turn at the knot (a tight bolt)
//   swivel    they cannot slide, and turn freely about the knot (a pin, a bearing)
//
// Knots are chosen as anchors and loads are: select them in the view, then Fix, Swivel or Free in the bar at the pointer
// while Contact is in front. "lock all knots (fastened)" stays as it is and works beside this.
// The scene keeps them as  fastened: [{frame: [strand, knot along it], how: 'fixed' | 'swivel'}]  (a top-level key the
// app's own code passes through unchanged), so a saved scene opens with its fastened knots.
//
// How it reaches the solver, without a change to the generated code: a fastened knot is a locked contact (it cannot
// slide), and a locked contact cannot turn while the scene's rotational friction is on. So a fixed knot needs that
// friction on (it is switched on when the first knot is fixed, and the status line says so), and a swivel knot gets its
// turning back through shared/testfit/replay.js · turning. The GPU kernel has no such exception: there a swivel knot
// is held like a fixed one, and the panel says so.
import { turning } from '../shared/testfit/replay.js';
import { fkey } from '../simulate/js/topology.js';

const KEY = 'fastened', WORD = { fixed: 'fixed', swivel: 'swivel' };

export function mount(m) {
  const app = m.WS.app, A = app.A, root = m.root, $ = (id) => root.getElementById(id);
  const ck = $('ck-locked'); if (!ck || $('fk-box')) return null;
  const box = document.createElement('div'); box.id = 'fk-box';
  box.innerHTML = '<div class="readout" id="fk-ro" role="status"></div><div class="wv-fk-list" id="fk-list"></div>';
  ck.closest('.row').after(box);
  const marks = document.createElement('div'); marks.className = 'wv-fk-marks'; marks.setAttribute('aria-hidden', 'true'); m.viewport.append(marks);

  const list = () => (A.scene && A.scene.extra && Array.isArray(A.scene.extra[KEY]) ? A.scene.extra[KEY] : []);
  const knot = (f) => (A.topo && f ? A.topo.knotOf(f[0], f[1]) : null);
  const sig = () => JSON.stringify(list()) + '|' + (A.scene ? `${!!A.scene.contact.locked}${!!A.scene.contact.rot_friction}` : '') + '|' + (A.gpu ? 'gpu' : 'cpu');
  const last = { model: null, sig: null, mine: [], mask: null, off: null, shown: '' };

  /** the fastened knots onto the solver that stands: locks, and the turning of the swivel ones */
  function apply() {
    const sv = A.model; if (!sv || !sv.contact || !A.topo || !A.scene) return;
    const fixed = [], swivel = [];
    for (const x of list()) { const kn = knot(x.frame); if (kn) (x.how === 'swivel' ? swivel : fixed).push(kn.edge); }
    const all = [...fixed, ...swivel];
    if (last.off) { last.off(); last.off = null; }
    if (last.model === sv && !A.scene.contact.locked) {            // knots that were let go: free to slide again (not the probe knot of a test that is armed)
      const held = A.test && A.test.state !== 'off' ? A.test.probeEdge : null, gone = last.mine.filter(e => !all.includes(e) && e !== held);
      if (gone.length) sv.contact.unlock(sv._mask(gone));
    }
    if (all.length) sv.contact.lock(sv._mask(all));
    if (swivel.length && !A.gpu) last.off = turning(sv, A.scene, Object.fromEntries(swivel.map(e => [e, 'free'])));
    if (A.gpu && (all.length || last.mine.length)) { try { A.gpu.updateParams(0); } catch (e) { console.warn('fastened knots: the GPU solver did not take the locks', e); } }
    last.model = sv; last.mine = all; last.mask = all.length ? sv._mask(all) : null; last.sig = sig();
  }
  /** something else unlocked the knots (the "lock all" box taken off, a reset): put the locks back */
  const lost = () => { const C = A.model && A.model.contact, k = last.mask; if (!C || !k || last.model !== A.model) return false; for (let c = 0; c < k.length; c++) if (k[c] && !C.locked[c]) return true; return false; };

  function render() {
    const L = list(), n = { fixed: 0, swivel: 0 }; for (const x of L) n[x.how === 'swivel' ? 'swivel' : 'fixed']++;
    const gpuSwivel = n.swivel && A.gpu && A.scene && A.scene.contact.rot_friction, noTurnHold = n.fixed && A.scene && !A.scene.contact.rot_friction;
    const text = !L.length ? 'single knots: select them in the view, then Fix or Swivel'
      : `fastened: ${[n.fixed && `${n.fixed} fixed`, n.swivel && `${n.swivel} swivel`].filter(Boolean).join(' · ')}` +
        (gpuSwivel ? ' · the GPU solver holds a swivel knot against turning: the CPU solver lets it turn (Solver)' : '') +
        (noTurnHold ? ' · a fixed knot holds against turning only with rotational friction on (knot mechanics, below)' : '');
    const html = L.map((x, i) => { const kn = knot(x.frame); return `<span class="wv-fk-chip" data-how="${x.how === 'swivel' ? 'swivel' : 'fixed'}"><b>${kn ? 'c' + kn.edge : '?'}</b> ${WORD[x.how] || 'fixed'}<button type="button" data-i="${i}" title="let this knot go: free to slide and to turn" aria-label="let ${kn ? 'c' + kn.edge : 'this knot'} go">×</button></span>`; }).join('');
    const key = text + html; if (key === last.shown) return; last.shown = key;
    const ro = $('fk-ro'); ro.textContent = text; ro.className = 'readout' + (gpuSwivel || noTurnHold ? ' warn' : '');
    $('fk-list').innerHTML = html;
  }
  $('fk-list').addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (!b) return; const x = list()[+b.dataset.i]; if (x) set([x.frame], null); });

  /** frames: knots as the selection has them ([strand, knot along it]); how: 'fixed' | 'swivel' | null (let go) */
  function set(frames, how) {
    const sc = A.scene; if (!sc || !A.topo) return;
    const cur = list().slice(), done = new Set(); let note = '';
    for (const f of frames) {
      const kn = knot(f); if (!kn || done.has(kn.edge)) continue; done.add(kn.edge);
      const i = cur.findIndex(x => { const k2 = knot(x.frame); return k2 && k2.edge === kn.edge; }); if (i >= 0) cur.splice(i, 1);
      if (how) cur.push({ frame: [kn.a[0], kn.a[1]], how });
    }
    if (cur.length) sc.extra[KEY] = cur; else delete sc.extra[KEY];
    if (how === 'fixed' && !sc.contact.rot_friction) { const r = $('ck-rotf'); if (r && !r.checked) { r.click(); note = ' · rotational friction is switched on: a fixed knot holds against turning through it (Contact › knot mechanics)'; } }
    apply(); render(); if (A.model) A.model.converged = false;       // a knot that is held or let go: what was converged was of before
    app.status(`${done.size} knot${done.size === 1 ? '' : 's'} ${how === 'fixed' ? 'fixed: no slide, no turn' : how === 'swivel' ? 'set to swivel: no slide, free to turn' : 'let go'}${note}`);
  }
  /** what the bar at the pointer offers for a selection of knots while Contact is in front */
  function actions(sel) {
    const n = sel.length, s = n === 1 ? '' : ` (${n})`, go = (how) => () => { set(sel.map(f => [f[0], f[1]]), how); app.select([]); };
    const any = sel.some(f => { const kn = knot(f); return kn && list().some(x => { const k2 = knot(x.frame); return k2 && k2.edge === kn.edge; }); });
    return [{ icon: 'knot-fixed', label: `Fix${s}`, title: 'the two laths can neither slide nor turn at this knot (a tight bolt)', run: go('fixed') },
      { icon: 'knot-swivel', label: `Swivel${s}`, title: 'the two laths cannot slide at this knot and turn freely about it (a pin)', run: go('swivel') },
      ...(any ? [{ icon: 'knot-free', label: `Free${s}`, title: 'let the knot go: free to slide and to turn', run: go(null) }] : [])];
  }

  // marks on the view: a filled dot for a fixed knot, a ring for a swivel knot
  let raf = 0;
  function place() {
    raf = 0; const L = list(), sv = A.model, v = A.view;
    if (!L.length || !sv || !v || !v.camera || !v.canvas || !m.viewport.getClientRects().length) { if (marks.childElementCount) marks.replaceChildren(); return; }
    while (marks.childElementCount > L.length) marks.lastElementChild.remove();
    while (marks.childElementCount < L.length) marks.append(document.createElement('i'));
    const st = sv.st, r = v.canvas.getBoundingClientRect(), o = m.viewport.getBoundingClientRect(), P = v.controls.target.clone();
    L.forEach((x, i) => {
      const el = marks.children[i], nid = st.nodeFrameIds.get(fkey(x.frame[0], x.frame[1]));
      if (nid === undefined) { el.hidden = true; return; }
      P.set(st.X[3 * nid], st.X[3 * nid + 1], st.X[3 * nid + 2]).project(v.camera);
      el.hidden = P.z > 1 || P.z < -1; el.className = x.how === 'swivel' ? 'swivel' : 'fixed';
      el.style.transform = `translate(${(r.left - o.left + (P.x + 1) / 2 * r.width).toFixed(1)}px, ${(r.top - o.top + (1 - P.y) / 2 * r.height).toFixed(1)}px)`;
    });
    raf = requestAnimationFrame(place);
  }

  m.syncs.push(() => {
    if (A.model && (A.model !== last.model || sig() !== last.sig || lost())) apply();
    render(); if (!raf && list().length) raf = requestAnimationFrame(place);
  });
  return (m.fasten = { set, actions, list, apply });
}
