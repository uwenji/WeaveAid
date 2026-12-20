// Test fit · the replay of one physical test in Simulate's own CPU solver (simulate/js, unchanged).
//   relax the weave on its supports -> fasten the probe knot -> load it as the rig did -> at every travel increment read
//   the force at the probe and how far the tracked knots slid along their two laths.
// The rig comes from the test's sheet (case.json, see index.js). Two probes:
//   'pin'    the solver's own displacement probe: the knot is held and moved along the axis (calibrate.js replayDisplacement)
//   'rope'   a rope from the knot to a pulley: it only pulls, along the line to the pulley, and travel is the rope taken in.
//            The test starts from a pre-load, which is the zero of travel, force and slides, as on the UTM.
// The cycles follow each other with no reset, so what a knot has slid stays with it into the next cycle.
// No DOM and no files: runs in the page and in Node.
import { Scene } from '../../simulate/js/scene.js';
import { Mesh } from '../../simulate/js/mesh.js';
import { buildTopology, fkey } from '../../simulate/js/topology.js';
import { CpuSolver, deepClone } from '../../simulate/js/solver_cpu.js';
import { PARAMS } from '../../simulate/js/calibrate.js';
import { LENGTH_TO_M } from '../../simulate/js/units.js';
import { schedule } from './data.js';

export { Scene, Mesh, buildTopology, fkey, CpuSolver, deepClone, PARAMS };

/** the model of a test: the scene (parsed JSON) on its lattice (bytes of the mesh file).
 *  phase: which lath is on top. null as the scene has it; 0 or 1 sets weave.seed_strand_phase (1 flips every knot). */
export function buildModel(sceneJSON, meshBytes, meshName, phase = null) {
  const base = String(meshName).replace(/\.[^.]+$/, '');
  const sc = Scene.fromJSON(sceneJSON, base);
  if (phase != null) sc.weave.seed_strand_phase = phase | 0;
  const mesh = Mesh.fromBytes(meshBytes instanceof Uint8Array ? meshBytes : new Uint8Array(meshBytes), meshName, sc.mesh.scale);
  const topo = buildTopology(mesh, sc.weave, sc.section.height, null);
  return { sc, topo };
}

// calibrate.js PARAMS, plus the advanced beam factors and a few solver-side values the Calibration panel does not list
const EXTRA = {
  epsilon: ['contact', 'epsilon'], activation_flat: ['beam', 'activation_flat'], activation_edge: ['beam', 'activation_edge'],
  activation_twist: ['beam', 'activation_twist'], stiffness_flat: ['beam', 'stiffness_flat'], stiffness_edge: ['beam', 'stiffness_edge'],
  stiffness_axial: ['beam', 'stiffness_axial'], stiffness_shear: ['beam', 'stiffness_shear'], density: ['material', 'density'],
};
export const VALUE_NAMES = [...Object.keys(PARAMS), ...Object.keys(EXTRA), 'beam_mode', 'rot_friction'];
/** set values on a scene by their names: those of calibrate.js, the advanced beam factors, beam_mode, rot_friction */
export function applyValues(sc, values) {
  for (const [k, v] of Object.entries(values || {})) {
    if (k === 'beam_mode') { sc.beam.mode = v; continue; }
    if (k === 'rot_friction') { sc.contact.rot_friction = !!v; continue; }
    if (PARAMS[k]) PARAMS[k][1](sc, v);
    else if (EXTRA[k]) sc[EXTRA[k][0]][EXTRA[k][1]] = +v;
    else throw new Error(`unknown value ${k}`);
  }
  return sc;
}

/** the frame key of the probe knot: probe.frame [i, j], or probe.knot (the label in the view without the c), or the probe of the scene's Test panel */
export function probeKey(topo, probe, sc = null) {
  if (probe && probe.frame) return fkey(probe.frame[0], probe.frame[1]);
  if ((!probe || probe.knot == null) && sc && sc.utm && sc.utm.probe && sc.utm.probe.frame) return fkey(sc.utm.probe.frame[0], sc.utm.probe.frame[1]);
  for (const [k, e] of topo.frameToKnot) if (e === probe.knot) return k;
  throw new Error(`the probe knot c${probe && probe.knot} is not a knot of this weave`);
}
/** replay options that follow from the rig: sideways 'free' = the probe only drives the knot along its axis; clamp = the bolt holds the two laths against turning */
export function rigOptions(probe = {}) {
  return { ...(probe.sideways ? { pin: probe.sideways === 'free' ? 'z' : 'xyz' } : {}), ...(probe.fasten === false ? { fasten: false } : {}), ...(probe.clamp === false ? { probe_rot: 'free' } : {}) };
}

function knotIndex(st, edge) { const c = Array.from(st.knotEdges).indexOf(edge); if (c < 0) throw new Error(`c${edge} is not a knot of this weave`); return c; }

/**
 * How fastened knots may turn. A fastened (locked) knot cannot slide; with the solver's rotational friction on it cannot
 * turn either: that is a fixed knot. how: {edge: 'free' | 'friction' | {torque}} makes some of them swivel:
 *   'free'      the two laths turn about the knot freely (a pin, a bearing)
 *   'friction'  the knot turns against the rotational friction of any other knot
 *   {torque}    the knot grips up to this torque
 * Without rotational friction in the scene every knot turns freely, fastened or not, and this changes nothing.
 * -> a function that takes it off again (CPU solver only: the GPU kernel holds every locked knot against turning)
 */
export function turning(sv, sc, how) {
  const C = sv.contact, st = sv.st; if (!C || !C._rotationalFriction) return () => {};
  const list = Object.entries(how).map(([edge, h]) => ({ c: knotIndex(st, +edge), h })); if (!list.length) return () => {};
  const orig = C._rotationalFriction, req = 0.38 * Math.sqrt(sc.section.width * sc.section.width / Math.sin(Math.PI / 3));
  const mine = function (...a) {
    const was = list.map(({ c }) => [C.locked[c], C.Fn[c]]);
    for (const { c, h } of list) { C.locked[c] = 0; if (h === 'free') C.Fn[c] = 0; else if (h && h.torque != null) C.Fn[c] = h.torque / Math.max(sc.contact.rot_factor * sc.contact.mu * req, 1e-12); }
    const r = orig.apply(C, a);
    list.forEach(({ c }, i) => { C.locked[c] = was[i][0]; C.Fn[c] = was[i][1]; });
    return r;
  };
  C._rotationalFriction = mine;
  return () => { if (C._rotationalFriction === mine) C._rotationalFriction = orig; };
}

/** which of the two laths of a knot is the test's over lath: the one named on the sheet (the frame of the lath that carries
 *  the O tape), else the model's own over lath. -> 0 | 1 (side a or b of the knot) */
export function overSide(topo, edge, overFrame = null) {
  const kn = topo.knots.get(edge);
  return overFrame ? (kn.a[0] === overFrame[0] && kn.a[1] === overFrame[1] ? 0 : 1) : (topo.isOver(kn.a[0], kn.a[1]) ? 0 : 1);
}
/** is the lath that carries the O tape (sheet: laths.over) the one that lies on top in the model?
 *  The solver's "over" lath sits on the + side of the lattice normal, so it lies on top only where that normal points to the
 *  side the tapes were seen from. top: that side as a direction, by default against the scene's gravity. */
export function overAgrees(topo, edge, overFrame, top = [0, 0, 1]) {
  const kn = topo.knots.get(edge); if (!kn) throw new Error(`c${edge} is not a knot of this weave`);
  const sheet = kn.a[0] === overFrame[0] && kn.a[1] === overFrame[1] ? 0 : kn.b && kn.b[0] === overFrame[0] && kn.b[1] === overFrame[1] ? 1 : -1;
  const en = topo.mesh && topo.mesh.edgeNormals;
  if (sheet < 0 || !en) return { known: false, agrees: false };
  const up = en[3 * edge] * top[0] + en[3 * edge + 1] * top[1] + en[3 * edge + 2] * top[2];
  if (Math.abs(up) < 0.05) return { known: false, agrees: false };                       // the normal lies across the viewing side: cannot tell
  const solverOver = topo.isOver(kn.a[0], kn.a[1]) ? 0 : 1, onTop = up > 0 ? solverOver : 1 - solverOver;
  return { known: true, agrees: sheet === onTop, normal_up: up > 0 };
}

/** where the knot c sits along its over and its under lath [scene length]: the arc length of the contact point on each.
 *  elastic: add the elastic offset of the stick spring, split along the two laths, which is what a camera sees as the
 *  crossing of the two centre lines (slides.js of WeaveSim, 27 Nov 2026). Off by default: the first S26 fits were made without. */
function arcs(sv, topo, arc0, c, overFrame = null, elastic = false) {
  const st = sv.st, c0 = sv.contact, X = st.X, edge = st.knotEdges[c], os = overSide(topo, edge, overFrame), a = [0, 0], P = [null, null], T = [null, null];
  for (let side = 0; side < 2; side++) {
    const u = st.u[2 * c + side], nseg = c0.nseg[2 * c + side], off = c0.segOff[2 * c + side];
    const i = Math.min(Math.max(Math.floor(u), 0), Math.max(nseg - 1, 0)), t = Math.min(Math.max(u - i, 0), 1), j = off + i;
    a[side] = arc0[j] + t * st.l0[j];
    if (elastic) {
      const n0 = st.segI0[j], n1 = st.segI1[j], p = [0, 0, 0], d = [0, 0, 0]; let L = 0;
      for (let q = 0; q < 3; q++) { p[q] = (1 - t) * X[3 * n0 + q] + t * X[3 * n1 + q]; d[q] = X[3 * n1 + q] - X[3 * n0 + q]; L += d[q] * d[q]; }
      L = Math.sqrt(L) || 1; for (let q = 0; q < 3; q++) d[q] /= L;
      P[side] = p; T[side] = d;
    }
  }
  if (elastic) {
    const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    const S = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], tab = dot(T[0], T[1]), sa = dot(S, T[0]), sb = dot(S, T[1]), det = 1 - tab * tab;
    if (det > 1e-8) { a[0] += (sa - sb * tab) / det; a[1] += -(sb - sa * tab) / det; }
  }
  return { over: a[os], under: a[1 - os] };
}

/** how the two laths of knot c are bent over the lengths their tapes cover: {over, under} in 1 / scene length, + where the lath
 *  is convex towards `top` (the side the camera looks from), as the tracker's curv_over and curv_under.
 *  A tape is stuck to its lath, so the stretch that is read stays where the knot was at the zero state (centre: arc lengths
 *  {over, under} of that state); spans: {over, under} lengths of the taped stretches. The centre line through the solver's
 *  nodes in that stretch is fitted with a parabola in the plane of the lath's length and the knot's normal. */
function bends(sv, topo, arc0, c, overFrame, centre, spans, top) {
  const st = sv.st, c0 = sv.contact, X = st.X, edge = st.knotEdges[c], os = overSide(topo, edge, overFrame), T = [null, null], J = [0, 0];
  for (let side = 0; side < 2; side++) {
    const u = st.u[2 * c + side], nseg = c0.nseg[2 * c + side], off = c0.segOff[2 * c + side];
    const j = off + Math.min(Math.max(Math.floor(u), 0), Math.max(nseg - 1, 0)), n0 = st.segI0[j], n1 = st.segI1[j], d = [0, 0, 0]; let L = 0;
    for (let q = 0; q < 3; q++) { d[q] = X[3 * n1 + q] - X[3 * n0 + q]; L += d[q] * d[q]; }
    L = Math.sqrt(L) || 1; T[side] = d.map(v => v / L); J[side] = j;
  }
  const a = T[0], b = T[1], n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nl = Math.hypot(n[0], n[1], n[2]) || 1;
  const sgn = (n[0] * top[0] + n[1] * top[1] + n[2] * top[2]) < 0 ? -1 : 1; for (let q = 0; q < 3; q++) n[q] *= sgn / nl;
  const out = { over: NaN, under: NaN };
  for (let side = 0; side < 2; side++) {
    const key = side === os ? 'over' : 'under', s = st.segStrand[J[side]], j0 = st.segOffset[s], j1 = st.segOffset[s + 1], mid = centre[key], half = spans[key] / 2;
    const nodes = [];                                                 // [arc length, node] along the strand
    for (let j = j0; j < j1; j++) nodes.push([arc0[j], st.segI0[j]]);
    nodes.push([arc0[j1 - 1] + st.l0[j1 - 1], st.segI1[j1 - 1]]);
    let pick = nodes.filter(([s_]) => Math.abs(s_ - mid) <= half);
    if (pick.length < 4) pick = nodes.slice().sort((p, q) => Math.abs(p[0] - mid) - Math.abs(q[0] - mid)).slice(0, 4).sort((p, q) => p[0] - q[0]);
    const A = pick[0][1], B = pick[pick.length - 1][1], t = [X[3 * B] - X[3 * A], X[3 * B + 1] - X[3 * A + 1], X[3 * B + 2] - X[3 * A + 2]], tl = Math.hypot(t[0], t[1], t[2]) || 1;
    for (let q = 0; q < 3; q++) t[q] /= tl;
    const tn = t[0] * n[0] + t[1] * n[1] + t[2] * n[2], m = [n[0] - tn * t[0], n[1] - tn * t[1], n[2] - tn * t[2]], ml = Math.hypot(m[0], m[1], m[2]) || 1;
    // least squares w = c0 + c1 x + c2 x²: x along the chord, w towards `top`
    let S0 = 0, S1 = 0, S2 = 0, S3 = 0, S4 = 0, W0 = 0, W1 = 0, W2 = 0; const xm = pick.length;
    for (const [, i] of pick) {
      const dx = X[3 * i] - X[3 * A], dy = X[3 * i + 1] - X[3 * A + 1], dz = X[3 * i + 2] - X[3 * A + 2];
      const x = dx * t[0] + dy * t[1] + dz * t[2] - tl / 2, w = (dx * m[0] + dy * m[1] + dz * m[2]) / ml;
      S0 += 1; S1 += x; S2 += x * x; S3 += x * x * x; S4 += x * x * x * x; W0 += w; W1 += w * x; W2 += w * x * x;
    }
    out[key] = xm >= 3 ? -2 * solve3(S0, S1, S2, S3, S4, W0, W1, W2)[2] : NaN;
  }
  return out;
}
/** the normal equations of the parabola: [[S0 S1 S2] [S1 S2 S3] [S2 S3 S4]] c = [W0 W1 W2] */
function solve3(S0, S1, S2, S3, S4, W0, W1, W2) {
  const M = [[S0, S1, S2, W0], [S1, S2, S3, W1], [S2, S3, S4, W2]];
  for (let i = 0; i < 3; i++) {
    let p = i; for (let r = i + 1; r < 3; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    [M[i], M[p]] = [M[p], M[i]]; if (Math.abs(M[i][i]) < 1e-300) return [NaN, NaN, NaN];
    for (let r = 0; r < 3; r++) if (r !== i) { const f = M[r][i] / M[i][i]; for (let q = i; q < 4; q++) M[r][q] -= f * M[i][q]; }
  }
  return [M[0][3] / M[0][0], M[1][3] / M[1][1], M[2][3] / M[2][2]];
}

/** What a camera reads at the tracked knots, counted from the state the solver stands in now (the zero of the test):
 *  ks {K11: index of the knot}, ref {K11: {over, under}} the arc lengths at the zero, at(name, c) the arc lengths now,
 *  bendAt(name, c) the bending of both laths over their taped stretches [1/m]. o.elastic as in arcs().
 *  The replay below and the player of live.js both read through this. */
export function knotReader(sv, sc, topo, rig, o = {}) {
  const st = sv.st, KNOTS = rig.knots || {}, LATHS = rig.laths || {};
  const arc0 = new Float64Array(st.m);
  for (let s = 0; s < st.S; s++) { let a = 0; for (let j = st.segOffset[s]; j < st.segOffset[s + 1]; j++) { arc0[j] = a; a += st.l0[j]; } }
  const ks = Object.fromEntries(Object.entries(KNOTS).map(([name, e]) => [name, knotIndex(st, e)]));
  const at = (name, c) => arcs(sv, topo, arc0, c, LATHS[name] && LATHS[name].over, !!o.elastic);
  const ref = Object.fromEntries(Object.entries(ks).map(([name, c]) => [name, at(name, c)]));
  // the bending of the two laths at each tracked knot, over the stretch its tapes cover
  const toM = LENGTH_TO_M[sc.units.length] || 1, TAPES = rig.tapes || {}, spans = { over: 1e-3 * (TAPES.over_mm ?? 90) / toM, under: 1e-3 * (TAPES.under_mm ?? 125) / toM };
  const g_ = sc.loads && sc.loads.gravity && sc.loads.gravity.direction, TOP = rig.top || (g_ ? g_.map(v => -v) : [0, 0, 1]);
  const bendAt = (name, c) => { const b = bends(sv, topo, arc0, c, LATHS[name] && LATHS[name].over, ref[name], spans, TOP); return { over: b.over / toM, under: b.under / toM }; };
  return { ks, ref, at, bendAt };
}

/**
 * One replay of the test with the scene sc (already carrying its values) on the topology topo.
 * rig:  {probe: {knot | frame, axis}, knots: {K11: 75, …}, laths: {K11: {over: [i, j]}}}
 * opts: relax_iter, step_iter, avg_iter, n_steps, cycles, dmax [scene length], ramp (sub-steps of an increment),
 *       extra_iter and resid_tol (more iterations, 2000 at a time, while a step has not come to rest),
 *       fasten, lock_all, probe_rot 'locked' | 'friction' | 'free' | 'torque' (+ probe_torque), pin 'xyz' | 'z',
 *       probe 'pin' | 'rope' with rope_len, rope_offset [x, y], rope_k, pretension, elastic, onStep,
 *       keep: [step numbers] whose whole state (node positions, frames, knot places) is kept in `states`, for a picture
 * rig.tapes: {over_mm, under_mm} the taped stretch of each lath at a tracked knot (90 and 125 mm); rig.top: the side the camera looks from
 * -> {relax, pre, d, f, cycle, branch, iters, resid, knots: {K11: {over, under, slip, Fn, Ft, theta, bend_over, bend_under}}, probe, pos, tension, lean, states, seconds}
 *    d and the slides in scene length, f in scene force, bend_* in 1/m (+ convex towards the camera); index 0 is the zero state.
 */
export function replay(sc, topo, rig, opts = {}) {
  const o = { relax_iter: 60000, step_iter: 3000, avg_iter: 200, n_steps: 10, cycles: 1, dmax: 0.1, fasten: true, ramp: 1, pin: 'xyz', ...opts };
  const PROBE = { axis: [0, 0, -1], ...(rig.probe || {}) }, KNOTS = rig.knots || {}, LATHS = rig.laths || {};
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const sv = new CpuSolver(deepClone(sc), topo);
  const t0 = now();
  sv.run(o.relax_iter);
  const relax = { iterations: sv.st.iteration, residual: sv.st.residual, converged: sv.converged, seconds: (now() - t0) / 1e3 };
  sv.internalize();
  const st = sv.st, An = sv.anchors, ax = PROBE.axis;
  const pk = probeKey(topo, PROBE, sc), nid = st.nodeFrameIds.get(pk);
  const probeEdge = topo.frameToKnot.get(pk);
  if (o.fasten) { sv.contact.lock(sv._mask([probeEdge])); }
  if (o.lock_all) sv.lockContacts();
  // the bolt through the probe knot stops the two laths sliding but may let them turn about it: probe_rot 'friction' gives the
  // knot the rotational friction of any other knot, 'free' none, 'torque' a grip up to probe_torque; the default keeps the solver's lock
  if (o.fasten && o.probe_rot && o.probe_rot !== 'locked') turning(sv, sc, { [probeEdge]: o.probe_rot === 'torque' ? { torque: o.probe_torque } : o.probe_rot });
  const P0 = [st.X[3 * nid], st.X[3 * nid + 1], st.X[3 * nid + 2]];
  const nAvg = Math.max(o.avg_iter, 1), settle = Math.max(o.step_iter - o.avg_iter, 1);
  let drive, measure, pre = null;
  if (o.probe === 'rope') {
    const kR = o.rope_k ?? 1e5, L0 = o.rope_len ?? 0.30, off = o.rope_offset || [0, 0], T0 = o.pretension ?? 4.0;
    const P = [P0[0] + off[0], P0[1] + off[1], P0[2] - L0];
    const rope = { T: 0, dist: 0, Lr: Infinity, force: 0 };
    sv.mass[nid] += sc.solver.mass_scale * kR;                           // the rope's stiffness counts for the node's fictitious mass
    const beamApply = sv.beam.apply.bind(sv.beam);
    sv.beam.apply = (s_, F, Tq) => {
      beamApply(s_, F, Tq);
      const dx = P[0] - st.X[3 * nid], dy = P[1] - st.X[3 * nid + 1], dz = P[2] - st.X[3 * nid + 2], dist = Math.hypot(dx, dy, dz);
      const T = rope.force != null ? rope.force : Math.max(0, kR * (dist - rope.Lr));
      rope.T = T; rope.dist = dist;
      F[3 * nid] += T * dx / dist; F[3 * nid + 1] += T * dy / dist; F[3 * nid + 2] += T * dz / dist;
    };
    for (let r = 1; r <= 4; r++) { rope.force = T0 * r / 4; sv.converged = false; sv.run(r < 4 ? Math.max(1, settle >> 3) : settle); }
    const Lr0 = rope.dist - T0 / kR;
    rope.force = null; rope.Lr = Lr0;
    pre = { tension: T0, sink: P0[2] - st.X[3 * nid + 2], iterations: st.iteration - relax.iterations, rope_len: rope.dist, pulley: P, rope_k: kR };
    drive = (d) => { rope.Lr = Lr0 - d; };
    measure = () => { let acc = 0; for (let i = 0; i < nAvg; i++) { sv.step(1); acc += rope.T; } const T = acc / nAvg; const sx = st.X[3 * nid] - P[0], sy = st.X[3 * nid + 1] - P[1]; return { f: T - T0, tension: T, lean: Math.atan2(Math.hypot(sx, sy), st.X[3 * nid + 2] - P[2]) * 180 / Math.PI }; };
  } else {
    for (let k = 0; k < 3; k++) if (o.pin !== 'z' || k === 2) An.nodeFree[3 * nid + k] = 0;
    An.fixedAny[nid] = 1; An.allFree[nid] = 0;
    if (!An.fixedNodes.includes(nid)) An.fixedNodes.push(nid);
    if (sv.contact) sv.contact.setFixed(An.nodeFree);
    drive = (d) => { for (let k = 0; k < 3; k++) if (o.pin !== 'z' || k === 2) { st.X[3 * nid + k] = P0[k] + ax[k] * d; st.V[3 * nid + k] = 0.0; } };
    measure = () => { let acc = 0.0; for (let i = 0; i < nAvg; i++) { sv.step(1); acc += An.reactions[3 * nid] * ax[0] + An.reactions[3 * nid + 1] * ax[1] + An.reactions[3 * nid + 2] * ax[2]; } return { f: acc / nAvg }; };
  }
  // the state the slides are counted from: the start of the test (with the rope: after the pre-load)
  const Z = [st.X[3 * nid], st.X[3 * nid + 1], st.X[3 * nid + 2]];
  const { ks, ref, at, bendAt } = knotReader(sv, sc, topo, rig, o);
  const keep = (step) => { if (o.keep && o.keep.includes(step)) (out.states ||= []).push({ step, d: out.d[step], X: Array.from(st.X), Q: Array.from(st.Q), u: Array.from(st.u) }); };
  const out = { relax, pre, d: [0], f: [0], cycle: [0], branch: ['start'], iters: [0], resid: [st.residual], knots: {}, probe: { node: nid, edge: probeEdge, P0, zero: Z }, pos: [Z.slice()], tension: [pre ? pre.tension : 0], lean: [0] };
  for (const name of Object.keys(ks)) { const b = bendAt(name, ks[name]); out.knots[name] = { over: [0], under: [0], slip: [0], Fn: [sv.contact.Fn[ks[name]]], Ft: [sv.contact.Ft[ks[name]]], theta: [sv.contact.theta[ks[name]]], bend_over: [b.over], bend_under: [b.under] }; }
  keep(0);
  let dPrev = 0;
  for (const s of schedule(o.dmax, o.n_steps, o.cycles)) {
    const it0 = st.iteration;
    for (let r = 1; r <= o.ramp; r++) {
      drive(dPrev + (s.d - dPrev) * r / o.ramp);
      sv.converged = false;
      sv.run(r < o.ramp ? Math.max(1, Math.floor(settle / (2 * o.ramp))) : settle);
    }
    // a step that has not come to rest (a knot let go, or the rope went slack and the weave is still rising) gets more iterations
    for (let extra = 0; extra < (o.extra_iter || 0) && st.residual > (o.resid_tol ?? 0.05); extra += 2000) { sv.converged = false; sv.run(2000); }
    const m = measure();
    out.pos.push([st.X[3 * nid], st.X[3 * nid + 1], st.X[3 * nid + 2]]);
    out.tension.push(m.tension ?? m.f); out.lean.push(m.lean ?? 0);
    out.d.push(s.d); out.f.push(m.f); out.cycle.push(s.cycle); out.branch.push(s.branch); out.iters.push(st.iteration - it0); out.resid.push(st.residual);
    for (const [name, c] of Object.entries(ks)) {
      const a = at(name, c), K = out.knots[name];
      K.over.push(a.over - ref[name].over); K.under.push(a.under - ref[name].under); K.slip.push(st.slip[c]); K.Fn.push(sv.contact.Fn[c]); K.Ft.push(sv.contact.Ft[c]); K.theta.push(sv.contact.theta[c]);
      const b = bendAt(name, c); K.bend_over.push(b.over); K.bend_under.push(b.under);
    }
    keep(out.d.length - 1);
    dPrev = s.d;
    if (o.onStep) o.onStep(out);
  }
  out.seconds = (now() - t0) / 1e3;
  return out;
}
