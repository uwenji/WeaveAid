// Test fit · pictures of the tracked knots, taken in the view of the Simulate workspace (Ji, 19 Dec 2026: "export the
// screenshot image of the intersection"). In the browser only: it draws with the workspace's own view.
//
//   const P = await knotPictures(A, {rig, states, run, signs, name})
//
// states: whole states of the weave ({step, d, cycle, X, Q, u}), as a played test keeps them (live.js · states) or a
// replay does (replay.js · keep): at rest, at every turn of the travel, at the end. Each one is put on the solver in
// turn, pictured, and the state that stood before is put back, with the camera and the layers of the view.
//   the whole weave      from above its front, the probe knot and the tracked knots named (at rest and at the first turn)
//   each tracked knot    looked at along its own normal, its over lath lying level, about `field_mm` across. The ring
//                        is the knot. O and U are the places on the over and the under lath that lay in the knot at
//                        rest, as the tapes mark them in the test: from a letter to the ring, along the lath, is the slide.
// -> {field_mm, states: [{step, d, cycle, tag, words}], overview: {tag: jpeg data URL}, knots: {set: {tag: data URL}},
//     apart: {tag: {set: mm between the centre lines of the two laths}}}
import { overSide } from './replay.js';
import { showState } from './live.js';

const tick = () => new Promise(r => setTimeout(r, 0));

export async function knotPictures(A, { rig, states, run = null, signs = {}, name = '', size = 640, dist = 0.30, quality = 0.86 }) {
  const view = A.view, sv = A.model, st = sv.st, C = sv.contact, topo = A.topo;
  if (!states || !states.length) throw new Error('no kept states to picture');
  if (states[0].X.length !== st.X.length) throw new Error('the weave in the view is not the weave of this test');
  const cOf = (edge) => Array.from(st.knotEdges).indexOf(edge);
  /** a place on a lath of knot c: side 0 | 1, u in segments along that lath -> {at, t (direction of the lath)} */
  const onLath = (c, side, u) => { const nseg = C.nseg[2 * c + side], i = Math.min(Math.max(Math.floor(u), 0), Math.max(nseg - 1, 0)), t = Math.min(Math.max(u - i, 0), 1), j = C.segOff[2 * c + side] + i, a = st.segI0[j], b = st.segI1[j];
    const d = [0, 1, 2].map(q => st.X[3 * b + q] - st.X[3 * a + q]), l = Math.hypot(...d) || 1; return { at: [0, 1, 2].map(q => (1 - t) * st.X[3 * a + q] + t * st.X[3 * b + q]), t: d.map(v => v / l) }; };
  const knot = (edge) => { const c = cOf(edge), a = onLath(c, 0, st.u[2 * c]), b = onLath(c, 1, st.u[2 * c + 1]), T = [a.t, b.t];
    const n = [T[0][1] * T[1][2] - T[0][2] * T[1][1], T[0][2] * T[1][0] - T[0][0] * T[1][2], T[0][0] * T[1][1] - T[0][1] * T[1][0]], nl = (Math.hypot(...n) || 1) * (n[2] < 0 ? -1 : 1);
    return { c, at: [0, 1, 2].map(q => (a.at[q] + b.at[q]) / 2), n: n.map(v => v / nl), u: [st.u[2 * c], st.u[2 * c + 1]], apart: Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1], a.at[2] - b.at[2]) }; };
  const gl = view.canvas, V = view.controls.target.clone();
  const px = (a) => { V.set(a[0], a[1], a[2]).project(view.camera); return [(V.x + 1) / 2 * gl.width, (1 - V.y) / 2 * gl.height]; };
  const draw = () => { view.controls.update(); view.camera.updateMatrixWorld(true); view.renderer.render(view.scene, view.camera); };
  const css = (n, d) => (getComputedStyle(gl).getPropertyValue(n).trim() || d), ink = css('--fg', '#212324'), paper = css('--canvas', '#f6f6f5');
  const FONT = '"IBM Plex Sans", system-ui, sans-serif';
  const words = (s, i) => (s.step === 0 ? 'at rest, before the test' : i === states.length - 1 && !(s.d > 1e-9) ? 'after the last return' : `cycle ${s.cycle + 1} at ${(1e3 * s.d).toFixed(0)} mm`);
  const tagOf = (s, i) => (s.step === 0 ? 'rest' : i === states.length - 1 && !(s.d > 1e-9) ? 'end' : `peak${s.cycle + 1}`);
  const text = (g, t, x, y, { px: f = 15, bold = false, align = 'left' } = {}) => { g.font = `${bold ? 600 : 400} ${f}px ${FONT}`; g.textAlign = align; g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = paper; g.strokeText(t, x, y); g.fillStyle = ink; g.fillText(t, x, y); };
  const ring = (g, x, y, r = 13) => { g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); g.lineWidth = 5; g.strokeStyle = paper; g.stroke(); g.lineWidth = 2; g.strokeStyle = ink; g.stroke(); };
  const over = Object.fromEntries(Object.entries(rig.knots).map(([k, e]) => [k, overSide(topo, e, rig.laths && rig.laths[k] && rig.laths[k].over)]));
  const slide = (k, ch, step) => (run && run.knots && run.knots[k] && Number.isFinite(run.knots[k][ch][step]) ? 1e3 * run.knots[k][ch][step] * ((signs[k] && signs[k][ch]) || 1) : NaN);

  // what stands now, to put back afterwards
  const was = { X: Float64Array.from(st.X), Q: Float64Array.from(st.Q), u: Float64Array.from(st.u), pos: view.camera.position.clone(), tg: view.controls.target.clone(), auto: view.autoFit, probes: view.visible.probes, mesh: view.visible.mesh, shadow: view.visible.shadow, proj: view.projection };
  const out = { name, field_mm: 0, states: [], overview: {}, knots: Object.fromEntries(Object.keys(rig.knots).map(k => [k, {}])), apart: {} };
  try {
    view.anim = null; view.autoFit = false; if (view.projection !== 'persp') view.setProjection('persp');
    view.setVisible('probes', false); view.setVisible('mesh', false);
    showState(A, states[0]);
    view.lookFrom([0.28, -0.52, 0.81], { ms: 0, dist: 0.82 * view.fitDistance(), target: view.center }); draw();
    const home = { pos: view.camera.position.clone(), tg: view.controls.target.clone() };
    const rest = Object.fromEntries(Object.entries(rig.knots).map(([k, e]) => [k, knot(e)]));
    const box = Math.floor(Math.min(gl.width, gl.height) / 1.45), k2 = size / box, fov = (view.persp ? view.persp.fov : 38) * Math.PI / 180;
    out.field_mm = Math.round(2e3 * dist * Math.tan(fov / 2) * box / gl.height);
    for (let i = 0; i < states.length; i++) {
      const s = states[i], tag = tagOf(s, i), W = words(s, i); out.states.push({ step: s.step, d: s.d, cycle: s.cycle, tag, words: W });
      showState(A, s);
      out.apart[tag] = Object.fromEntries(Object.entries(rig.knots).map(([k, e]) => [k, 1e3 * knot(e).apart]));
      // the whole weave, with the knots named (at rest, and at the first turn)
      if (i === 0 || tag === 'peak1') {
        view.setVisible('shadow', was.shadow !== false); view.camera.position.copy(home.pos); view.controls.target.copy(home.tg); draw();
        const sh = gl.height, sw = Math.min(gl.width, Math.round(sh * 4 / 3)), sx = (gl.width - sw) / 2, w = 960, h = Math.round(w * sh / sw), f = w / sw;
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
        g.fillStyle = paper; g.fillRect(0, 0, w, h); g.drawImage(gl, sx, 0, sw, sh, 0, 0, w, h);
        const at = (a) => { const q = px(a); return [(q[0] - sx) * f, q[1] * f]; };
        text(g, `${name ? name + ' · ' : ''}${W}`, 14, 26, { bold: true });
        // each name on the far side of its knot from the probe, the probe's name on the far side from the knots
        const ks = Object.entries(rig.knots).map(([set, e]) => ({ set, e, q: at(knot(e).at) })), hasP = rig.probe && rig.probe.knot != null && cOf(rig.probe.knot) >= 0;
        const pq = hasP ? at(knot(rig.probe.knot).at) : [w / 2, h / 2];
        const put = (t, q, dx, dy) => { const l = Math.hypot(dx, dy) || 1, ux = dx / l; text(g, t, q[0] + 20 * ux, dy < 0 ? q[1] - 20 : q[1] + 30, { px: 13, bold: true, align: ux > 0.3 ? 'left' : ux < -0.3 ? 'right' : 'center' }); };
        if (hasP) { g.fillStyle = ink; g.strokeStyle = paper; g.lineWidth = 2.5; g.fillRect(pq[0] - 8, pq[1] - 8, 16, 16); g.strokeRect(pq[0] - 8, pq[1] - 8, 16, 16);
          const mx = ks.reduce((a, k) => a + k.q[0] - pq[0], 0), my = ks.reduce((a, k) => a + k.q[1] - pq[1], 0); put(`probe · c${rig.probe.knot}`, pq, ks.length ? -mx : 0, ks.length ? -my : -1); }
        for (const k of ks) { ring(g, k.q[0], k.q[1], 12); put(`${k.set} · c${k.e}`, k.q, k.q[0] - pq[0], k.q[1] - pq[1]); }
        out.overview[tag] = cv.toDataURL('image/jpeg', quality);
      }
      // each tracked knot, along its own normal, the over lath level
      view.setVisible('shadow', false);
      for (const [set, e] of Object.entries(rig.knots)) {
        const K = knot(e), o = over[set];
        V.set(K.at[0], K.at[1], K.at[2]); view.controls.target.copy(V); view.camera.position.set(K.at[0] + dist * K.n[0], K.at[1] + dist * K.n[1], K.at[2] + dist * K.n[2]); view.camera.lookAt(view.controls.target); draw();
        const q = onLath(K.c, o, st.u[2 * K.c + o]), a = px(q.at), b = px(q.at.map((v, j) => v + 0.01 * q.t[j])), th = Math.atan2(b[1] - a[1], b[0] - a[0]);
        const cx = gl.width / 2, cy = gl.height / 2, co = Math.cos(-th), si = Math.sin(-th);
        const to = (p) => { const x = p[0] - cx, y = p[1] - cy; return [size / 2 + k2 * (co * x - si * y), size / 2 + k2 * (si * x + co * y)]; };
        const cv = document.createElement('canvas'); cv.width = size; cv.height = size; const g = cv.getContext('2d');
        g.fillStyle = paper; g.fillRect(0, 0, size, size);
        g.save(); g.translate(size / 2, size / 2); g.rotate(-th); g.scale(k2, k2); g.drawImage(gl, -cx, -cy); g.restore();
        const now = to(px(K.at)); ring(g, now[0], now[1]);
        if (s.step) {
          const u0 = rest[set].u, marks = [['O', to(px(onLath(K.c, o, u0[o]).at))], ['U', to(px(onLath(K.c, 1 - o, u0[1 - o]).at))]];
          for (const [t, p] of marks) {
            let dx = p[0] - now[0], dy = p[1] - now[1]; if (Math.hypot(dx, dy) < 3) { dx = t === 'O' ? 1 : -1; dy = -1; } const kk = 17 / Math.hypot(dx, dy);
            g.beginPath(); g.arc(p[0], p[1], 5.5, 0, 2 * Math.PI); g.fillStyle = ink; g.fill(); g.lineWidth = 2; g.strokeStyle = paper; g.stroke();
            text(g, t, p[0] + kk * dx, p[1] + kk * dy + 5, { px: 14, bold: true, align: 'center' });
          }
        }
        text(g, `${set} · c${e} · ${W}`, 14, 26, { bold: true });
        const so = slide(set, 'over', s.step), su = slide(set, 'under', s.step);
        text(g, s.step && Number.isFinite(so) ? `slide from O ${Math.abs(so).toFixed(1)} mm along the over lath · from U ${Math.abs(su).toFixed(1)} mm along the under lath` : s.step ? 'ring: the knot · O, U: where it lay at rest' : 'ring: the knot', 14, size - 14, { px: 13 });
        out.knots[set][tag] = cv.toDataURL('image/jpeg', quality);
      }
      await tick();
    }
  } finally {
    st.X.set(was.X); st.Q.set(was.Q); st.u.set(was.u); view.updateGeometry(st);
    if (was.proj && view.projection !== was.proj) view.setProjection(was.proj);
    view.setVisible('probes', was.probes); view.setVisible('mesh', was.mesh); view.setVisible('shadow', was.shadow !== false);
    view.camera.position.copy(was.pos); view.controls.target.copy(was.tg); view.controls.update(); view.autoFit = was.auto; view.needsRender = true;
  }
  return out;
}
