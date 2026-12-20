// Test fit · a test played in the open Simulate workspace, on the workspace's own solver and in its own view.
//
// The replay of replay.js runs by itself, in Node or in a worker. This module puts the same test on the solver that the
// Simulate workspace shows, so that the test can be watched and played with the controls that are there:
//   Run / Pause      plays the test from where it stands: the same travel increments, sub-steps and iterations as the replay
//   Reset            takes the test off again (a fresh solver)
//   Monitor › Probe  the UTM record (dots), the fitted replay (line) and the force of the test as it is played (live probe)
// Nothing is added to a panel. What the module needs comes as one file, a "test to play" (tools/testplay.mjs writes it):
//   {format: 'weave-test-play', name, scene (JSON, with the fitted values), mesh: {name, base64 | bytes}, utm: {name, text},
//    rig: {probe, knots, laths}, replay: {…the sheet's replay options}, run: {d, f, cycle, branch, knots}, states: [{step, d, X, Q, u}],
//    series (data.js · series: test and replay at every point)}
// The Test panel (workspaces/simulate-test.js) makes the same object from the files of a test folder.
// The address weave/?test=<name>#simulate opens examples/tests/<name>.test.json (workspaces/simulate.js · ready).
//
// Only the CPU solver carries the rope (it is a force added after the beam forces), so the workspace is switched to CPU.
import { probeKey, knotReader, turning } from './replay.js';
import { schedule } from './data.js';
import { parseUTMCsv } from '../../simulate/js/utm.js';

const tick = () => new Promise(r => setTimeout(r, 0));
const until = async (cond, ms = 60000, what = 'the workspace') => { const t0 = Date.now(); while (!cond()) { if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`); await new Promise(r => setTimeout(r, 50)); } };

/** the live probe trace of the Monitor: the app adds its own readings of a pin probe to it, which a rope test does not have */
class TestTrace extends Array {
  push(p) { return p && p.test ? super.push(p) : this.length; }
  static get [Symbol.species]() { return Array; }
}
const point = (d, f) => { const p = [d, f]; p.test = true; return p; };

/**
 * Put the test on a solver that stands relaxed: fasten the probe knot, tie the rope, bring it to the pre-load.
 * sv: CpuSolver · sc: its scene · topo · rig: {probe} · o: the replay options of the sheet (probe 'rope', rope_len, rope_k,
 * pretension, step_iter, avg_iter, ramp, n_steps, cycles, dmax, extra_iter, resid_tol) · speed: > 1 plays with fewer iterations
 * a step (quicker, less settled) · onChunk(): called between the chunks of the pre-load, to let the page breathe
 * -> a test object: {points: [{step, cycle, branch, d, f}], run (what is played so far, as a replay: d, f, knots), state,
 *    states (whole states kept at rest, at every turn and at the end: {step, d, cycle, tag, X, Q, u}), stop(), travel, tension,
 *    onPoint, onEnd}
 */
export async function arm(sv, sc, topo, rig, o_ = {}, { speed = 1, onChunk = null } = {}) {
  const o = { step_iter: 3000, avg_iter: 200, n_steps: 10, cycles: 1, dmax: 0.1, fasten: true, ramp: 1, ...o_ };
  if (o.probe !== 'rope') throw new Error('this player ties a rope to the probe knot; a probe that is held and moved is replayed by UTM test, under All');
  const st = sv.st, PROBE = { axis: [0, 0, -1], ...(rig.probe || {}) };
  const pk = probeKey(topo, PROBE, sc), nid = st.nodeFrameIds.get(pk), probeEdge = topo.frameToKnot.get(pk);
  if (nid === undefined) throw new Error('the probe knot of the sheet is not a knot of this weave');
  sv.internalize();
  if (o.fasten) sv.contact.lock(sv._mask([probeEdge]));
  const noTurn = o.fasten && o.probe_rot && o.probe_rot !== 'locked' ? turning(sv, sc, { [probeEdge]: o.probe_rot === 'torque' ? { torque: o.probe_torque } : o.probe_rot }) : null;   // a swivel probe knot
  const every = Math.max(1, sc.solver.live_every | 0), nAvg = Math.max(o.avg_iter, 1), settle = Math.max(Math.round(o.step_iter / speed) - o.avg_iter, 1);
  const T = { sv, nid, probeEdge, points: [], state: 'pre-load', step: 0, total: 2 * o.n_steps * o.cycles, travel: 0, tension: 0, conv: false, speed, opts: o, iterations: 0 };
  const P0 = [st.X[3 * nid], st.X[3 * nid + 1], st.X[3 * nid + 2]];
  const kR = o.rope_k ?? 1e5, L0 = o.rope_len ?? 0.30, off = o.rope_offset || [0, 0], T0 = o.pretension ?? 4.0;
  const P = [P0[0] + off[0], P0[1] + off[1], P0[2] - L0], rope = { T: 0, dist: 0, Lr: Infinity, force: 0 };
  sv.mass[nid] += sc.solver.mass_scale * kR;
  const beamApply = sv.beam.apply.bind(sv.beam), beam = sv.beam;
  beam.apply = (s_, F, Tq) => {
    beamApply(s_, F, Tq);
    const dx = P[0] - st.X[3 * nid], dy = P[1] - st.X[3 * nid + 1], dz = P[2] - st.X[3 * nid + 2], dist = Math.hypot(dx, dy, dz);
    const t = rope.force != null ? rope.force : Math.max(0, kR * (dist - rope.Lr));
    rope.T = t; rope.dist = dist;
    F[3 * nid] += t * dx / dist; F[3 * nid + 1] += t * dy / dist; F[3 * nid + 2] += t * dz / dist;
  };
  const step0 = sv.step.bind(sv);
  // the pre-load, in four stages as the replay brings it on
  for (let r = 1; r <= 4; r++) {
    rope.force = T0 * r / 4; sv.converged = false;
    const n = r < 4 ? Math.max(1, settle >> 3) : settle;
    for (let done = 0; done < n && !sv.converged;) { const c = Math.min(every, n - done); step0(c); done += c; if (onChunk && done % (200 * every) < every) await onChunk(); }
  }
  const Lr0 = rope.dist - T0 / kR; rope.force = null; rope.Lr = Lr0;
  T.pre = { tension: T0, sink: P0[2] - st.X[3 * nid + 2], rope_len: rope.dist, pulley: P };
  T.points.push({ step: 0, cycle: 0, branch: 'start', d: 0, f: 0 });
  // what is played so far, in the shape of a replay (replay.js): the force and what a camera reads at the tracked knots
  const KR = rig.knots && Object.keys(rig.knots).length ? knotReader(sv, sc, topo, rig, o) : null;
  T.run = { d: [0], f: [0], cycle: [0], branch: ['start'], resid: [st.residual], knots: {} };
  if (KR) for (const [name, c] of Object.entries(KR.ks)) { const b = KR.bendAt(name, c); T.run.knots[name] = { over: [0], under: [0], bend_over: [b.over], bend_under: [b.under] }; }
  const record = (s, f) => {
    const R = T.run; R.d.push(s.d); R.f.push(f); R.cycle.push(s.cycle); R.branch.push(s.branch); R.resid.push(st.residual);
    if (KR) for (const [name, c] of Object.entries(KR.ks)) { const a = KR.at(name, c), b = KR.bendAt(name, c), K = R.knots[name]; K.over.push(a.over - KR.ref[name].over); K.under.push(a.under - KR.ref[name].under); K.bend_over.push(b.over); K.bend_under.push(b.under); }
  };
  // whole states of the weave, for pictures afterwards: at rest (the pre-load on), at every turn of the travel, at the end
  const keep = (step, s) => T.states.push({ step, d: s ? s.d : 0, cycle: s ? s.cycle : 0, tag: !s ? 'rest' : s.branch === 'load' ? `peak${s.cycle + 1}` : 'end', X: Float64Array.from(st.X), Q: Float64Array.from(st.Q), u: Float64Array.from(st.u) });
  T.states = []; keep(0, null);
  T.state = 'ready';

  // the test as a program: every `yield c` asks for c iterations of the solver
  function* run(n) { let done = 0; T.conv = false; while (done < n && !T.conv) { const c = Math.min(every, n - done); yield c; done += c; } }
  function* program() {
    let dPrev = 0; const more = Math.max(1, Math.round(2000 / speed));
    for (const s of schedule(o.dmax, o.n_steps, o.cycles)) {
      T.state = `cycle ${s.cycle + 1} of ${o.cycles}, ${s.branch === 'load' ? 'loading' : 'unloading'}`;
      for (let r = 1; r <= o.ramp; r++) {
        T.travel = dPrev + (s.d - dPrev) * r / o.ramp; rope.Lr = Lr0 - T.travel;
        yield* run(r < o.ramp ? Math.max(1, Math.floor(settle / (2 * o.ramp))) : settle);
      }
      for (let extra = 0; extra < Math.round((o.extra_iter || 0) / speed) && st.residual > (o.resid_tol ?? 0.05); extra += more) yield* run(more);
      let acc = 0; for (let i = 0; i < nAvg; i++) { yield 1; acc += rope.T; }
      T.step++; T.points.push({ step: T.step, cycle: s.cycle, branch: s.branch, d: s.d, f: acc / nAvg - T0, tension: acc / nAvg, residual: st.residual });
      record(s, acc / nAvg - T0);
      if ((s.branch === 'load' && T.step % (2 * o.n_steps) === o.n_steps) || T.step === T.total) keep(T.step, s);
      if (T.onPoint) T.onPoint(T.points[T.points.length - 1]);
      dPrev = s.d;
    }
    T.state = 'played';
  }
  const gen = program();
  // the solver's own step, while the test runs: the iterations it is asked for go to the program
  sv.step = (k = 1) => {
    if (T.state === 'played' || T.state === 'off') return step0(k);
    let done = 0;
    while (done < k) {
      const nx = gen.next();
      if (nx.done) { if (T.onEnd) T.onEnd(T); break; }
      step0(nx.value); done += nx.value; T.conv = sv.converged; T.iterations += nx.value; T.tension = rope.T;
    }
    if (T.state === 'played') { if (done < k) step0(k - done); } else sv.converged = false;      // the run goes on until the test is through
    return st;
  };
  T.stop = () => { T.state = 'off'; sv.step = step0; beam.apply = beamApply; sv.mass[nid] -= sc.solver.mass_scale * kR; if (noTurn) noTurn(); };
  T.force = () => rope.T - T0;
  /** the iterations the whole test asks for when no step ends early (for the run's limit) */
  T.budget = T.total * ((o.ramp - 1) * Math.max(1, Math.floor(settle / (2 * o.ramp))) + settle + nAvg + Math.round((o.extra_iter || 0) / speed));
  return T;
}

/** show a kept state of a replay (run.states[i]) on the solver and in the view of the workspace */
export function showState(A, state) {
  const st = A.model.st;
  if (state.X.length !== st.X.length || state.Q.length !== st.Q.length) throw new Error('this state belongs to another weave or another subdivision');
  st.X.set(state.X); st.Q.set(state.Q); if (state.u && state.u.length === st.u.length) st.u.set(state.u);
  A.view.updateGeometry(st);
}

const bytesOf = (b64) => { const s = atob(b64), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; };

/**
 * Open a test to play in the Simulate workspace: its scene and lattice through the workspace's own Open, the UTM record
 * and the fitted replay into the Monitor's probe chart, the solver relaxed with the workspace's own Run, then the rope.
 * ws: {A (the app object), root (the workspace's root)} · bundle: the parsed file · -> the test object (also A.test)
 */
export async function open(ws, bundle, { speed = 1, say = null } = {}) {
  const { A, root } = ws, $ = (id) => root.getElementById(id);
  const msg = (t, cls = '') => { const el = $('st-msg'); if (el) { el.textContent = t; el.className = 'st dim' + (cls ? ' ' + cls : ''); } if (say) say(t); };
  if (!bundle || bundle.format !== 'weave-test-play') throw new Error('not a test to play (format weave-test-play)');
  if (A.test && A.test.stop) { try { A.test.stop(); } catch (e) { /* a solver that is gone */ } A.test = null; }
  // 1 the scene with its lattice, as if the two files had been opened
  const mesh = new File([bundle.mesh.bytes || bytesOf(bundle.mesh.base64)], bundle.mesh.name), scene = new File([JSON.stringify(bundle.scene)], `${bundle.name}.json`, { type: 'application/json' });
  const before = A.model;
  $('file-scene').onchange({ target: { files: [scene, mesh], value: '' } });
  await until(() => A.model && A.model !== before && A.scene && !A.busy, 30000, 'the scene to open');
  // 2 the CPU solver
  if (A.backend !== 'cpu') { const chip = root.querySelector('#backend-chips .chip[data-backend="cpu"]'); if (chip) chip.click(); await until(() => A.backend === 'cpu' && !A.gpu && !A.busy, 30000, 'the CPU solver'); }
  // 3 the measurements, in the Monitor's probe chart
  if (bundle.utm && bundle.utm.text) { A.utmText = bundle.utm.text; A.utmName = bundle.utm.name || 'UTM'; A.utm = parseUTMCsv(bundle.utm.text, A.scene.units, { source: A.utmName }); }
  if (bundle.run) A.replay = { d: bundle.run.d, f: bundle.run.f };
  if (A.monitor && A.monitor.openGroup) A.monitor.openGroup('mon-probe');          // as the app does when a UTM record is opened
  // 4 relax, with the workspace's own Run
  msg(`${bundle.name}: relaxing the weave before the test…`);
  const sv = A.model; $('btn-run').click();
  await until(() => !A.running && !A.busy, 600000, 'the weave to relax');
  if (!sv.converged) msg(`${bundle.name}: the weave did not come to rest within the iteration limit; the test starts from where it stands`, 'warn');
  // 5 the rope and its pre-load
  msg(`${bundle.name}: fastening the probe knot and bringing the rope to its pre-load…`);
  const T = await arm(sv, A.scene, A.topo, bundle.rig, bundle.replay, { speed, onChunk: async () => { A.view.updateGeometry(sv.st); await tick(); } });
  A.view.updateGeometry(sv.st);
  T.name = bundle.name; T.bundle = bundle; A.test = T;
  A.probeTrace = new TestTrace(); A.probeTrace.push(point(0, 0));
  T.onPoint = (p) => { A.probeTrace.push(point(p.d, p.f)); msg(`${bundle.name}: ${T.state} · travel ${(1e3 * p.d).toFixed(0)} mm · force ${p.f.toFixed(1)} N · step ${p.step} of ${T.total}`); if (A.monitor && A.monitor.drawProbe) A.monitor.drawProbe(); };
  T.onEnd = () => { msg(`${bundle.name}: the test is played, ${T.total} steps. Replay plays it again; Reset takes the rope off.`); if (limit) { A.scene.solver.max_iter = limit.was; const f = $('nb-maxit'); if (f) f.value = limit.was; } setTimeout(() => { if (A.running && A.model === sv) $('btn-run').click(); }, 0); };   // the run pauses where the test ends
  // one Run plays the whole test: the iteration limit of the run is raised to what the test asks for, and put back at its end
  let limit = null;
  if ((A.scene.solver.max_iter | 0) < T.budget) { limit = { was: A.scene.solver.max_iter }; A.scene.solver.max_iter = T.budget + 1000; const f = $('nb-maxit'); if (f) f.value = A.scene.solver.max_iter; }
  if (A.monitor && A.monitor.drawProbe) A.monitor.drawProbe();
  msg(`${bundle.name}: ready. Run plays the test (${bundle.replay.cycles} cycle${bundle.replay.cycles === 1 ? '' : 's'} to ${(1e3 * bundle.replay.dmax).toFixed(0)} mm, ${T.total} steps); Monitor › Probe shows the force against the UTM record, Monitor › Test the tracked knots.`);
  return T;
}

/** weave/?test=<name>#simulate: open examples/tests/<name>.test.json when the workspace is ready (m: the workspace's handle) */
export async function fromAddress(m) {
  const q = new URLSearchParams(m.WS.search || ''), name = q.get('test'); if (!name) return null;
  if (!/^[\w.-]+$/.test(name)) throw new Error('test: a name of letters, digits, dot, dash');
  const A = m.WS.app.A, root = m.root, url = new URL(`../../examples/tests/${name}.test.json`, import.meta.url);
  await until(() => A.model && !A.busy, 60000, 'Simulate to start');
  const r = await fetch(url); if (!r.ok) throw new Error(`no test to play at examples/tests/${name}.test.json`);
  return open({ A, root }, await r.json(), { speed: Math.max(1, +(q.get('speed') || 1)) });
}
