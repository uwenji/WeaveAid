// Test fit · the search for the values that bring a replay closest to the test.
//   objective      force misfit + slide_weight × slide misfit + bend_weight × bending misfit (data.js)
//   Cma            (μ/μ_w, λ)-CMA-ES with the settings of Hansen's 2016 tutorial, the same as calibrate.js cmaes(), written
//                  as ask / tell so that its whole state is a JSON object: a fit that is cut short goes on from its last
//                  generation, on this machine or another
//   fitStage       the search in a box of values. Every generation is one batch of replays, handed to `evaluate`
//                  (worker processes in Node, one after the other in the page). It stops after its generations, when the
//                  step is small, or when `patience` generations in a row gained less than the replay's own noise
//   heldCheck      each fitted value × 0.8 and × 1.25: does the test hold it?
//   calibrationDoc the parameter file ('weave-calibration') that another scene of the same material and section takes
// No DOM and no files.
import { Rng } from '../../simulate/js/rng.js';
import { LOG_SCALED } from '../../simulate/js/calibrate.js';

export { Rng };
const LOG = new Set([...LOG_SCALED, 'stiffness_flat', 'stiffness_edge']);

/** values <-> a point of the unit box (log scale where a value spans decades) */
export const decode = (box, x) => Object.fromEntries(Object.keys(box).map((k, i) => { const [lo, hi] = box[k], t = Math.min(Math.max(x[i], 0), 1); return [k, LOG.has(k) ? Math.exp(Math.log(lo) + t * (Math.log(hi) - Math.log(lo))) : lo + t * (hi - lo)]; }));
export const encode = (box, v) => Float64Array.from(Object.keys(box), (k) => { const [lo, hi] = box[k], t = LOG.has(k) ? (Math.log(v[k]) - Math.log(lo)) / (Math.log(hi) - Math.log(lo)) : (v[k] - lo) / (hi - lo); return Math.min(Math.max(t, 0), 1); });
export const boxPenalty = (x) => { let s = 0; for (const v of x) s += Math.max(0, Math.abs(v - 0.5) - 0.5) ** 2; return 10.0 * s; };
/** the objective of a replay result {force: {rel}, slide: {rel}, bend: {rel}}. w: the slide weight, or {slide, bend} */
export const objective = (r, w = 0.5) => { const ws = typeof w === 'object' && w ? w.slide ?? 0.5 : w, wb = typeof w === 'object' && w ? w.bend || 0 : 0; return r.force.rel + ws * r.slide.rel + (wb && r.bend ? wb * r.bend.rel : 0); };

// ------------------------------------------------------------------------------------------------ CMA-ES, ask / tell
function eigSym(A) {
  const n = A.length, a = A.map(r => Float64Array.from(r)), V = Array.from({ length: n }, (_, i) => Float64Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i][j] * a[i][j];
    if (off < 1e-30) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(a[p][q]) < 1e-300) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
      for (let k = 0; k < n; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < n; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
    }
  }
  return { values: a.map((r, i) => r[i]), vectors: V };
}
const byValue = (F) => (a, b) => (F[a] < F[b] ? -1 : F[a] > F[b] ? 1 : a - b);

export class Cma {
  /** x0: start in the unit box; sigma0: first step; lambda: sets a generation (default 4 + 3 ln n) */
  constructor(x0, sigma0 = 0.25, { lambda = null, seed = 1 } = {}) {
    const n = x0.length; this.n = n; this.lam = lambda || 4 + Math.floor(3 * Math.log(n)); this.sigma0 = sigma0;
    this.m = Float64Array.from(x0); this.sigma = sigma0;
    this.C = Array.from({ length: n }, (_, i) => Float64Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
    this.B = this.C.map(r => Float64Array.from(r)); this.D = new Float64Array(n).fill(1);
    this.pc = new Float64Array(n); this.ps = new Float64Array(n);
    this.gen = 0; this.evals = 0; this.best = { f: Infinity, x: Array.from(x0) }; this.hist = [];
    this.rng = new Rng(seed); this.seed = seed; this.asked = null;
    this._consts();
  }
  _consts() {
    const n = this.n, lam = this.lam, mu = Math.floor(lam / 2);
    let w = Array.from({ length: mu }, (_, i) => Math.log((lam + 1) / 2) - Math.log(i + 1));
    const ws = w.reduce((a, b) => a + b, 0); w = w.map(v => v / ws);
    const mueff = 1 / w.reduce((a, v) => a + v * v, 0);
    const cc = (4 + mueff / n) / (n + 4 + 2 * mueff / n), cs = (mueff + 2) / (n + mueff + 5);
    const c1 = 2 / ((n + 1.3) ** 2 + mueff), cmu = Math.min(1 - c1, 2 * (mueff - 2 + 1 / mueff) / ((n + 2) ** 2 + mueff));
    const damps = 1 + 2 * Math.max(0, Math.sqrt((mueff - 1) / (n + 1)) - 1) + cs, chiN = Math.sqrt(n) * (1 - 1 / (4 * n) + 1 / (21 * n * n));
    this.k = { mu, w, mueff, cc, cs, c1, cmu, damps, chiN };
  }
  /** the sets of the next generation, as points of the unit box (they may lie a little outside: boxPenalty) */
  ask() {
    if (this.asked) return this.asked.X;
    const { n, lam, B, D, m, sigma, rng } = this, Y = [], X = [];
    for (let k = 0; k < lam; k++) {
      const z = Float64Array.from({ length: n }, () => rng.normal()), y = new Float64Array(n);
      for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n; j++) s += B[i][j] * D[j] * z[j]; y[i] = s; }
      Y.push(y); X.push(Float64Array.from(m, (v, i) => v + sigma * y[i]));
    }
    this.asked = { X, Y };
    return X;
  }
  /** the objective of each set of ask(), in the same order */
  tell(F) {
    const { n, lam } = this, { mu, w, mueff, cc, cs, c1, cmu, damps, chiN } = this.k, { X, Y } = this.asked;
    if (F.length !== lam) throw new Error(`tell: ${F.length} values for ${lam} sets`);
    this.evals += lam; this.gen++;
    const idx = F.map((_, i) => i).sort(byValue(F));
    if (F[idx[0]] < this.best.f) this.best = { f: F[idx[0]], x: Array.from(X[idx[0]]) };
    const mOld = this.m, m = new Float64Array(n);
    for (let k = 0; k < mu; k++) for (let i = 0; i < n; i++) m[i] += w[k] * X[idx[k]][i];
    const yw = Float64Array.from(m, (v, i) => (v - mOld[i]) / this.sigma), B = this.B, D = this.D, ps = this.ps, pc = this.pc;
    const t1 = new Float64Array(n); for (let j = 0; j < n; j++) { let s = 0; for (let i = 0; i < n; i++) s += B[i][j] * yw[i]; t1[j] = s / D[j]; }
    const cinv = new Float64Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n; j++) s += B[i][j] * t1[j]; cinv[i] = s; }
    const csn = Math.sqrt(cs * (2 - cs) * mueff);
    for (let i = 0; i < n; i++) ps[i] = (1 - cs) * ps[i] + csn * cinv[i];
    const psn = Math.sqrt(ps.reduce((a, v) => a + v * v, 0));
    const hsig = psn / Math.sqrt(1 - (1 - cs) ** (2 * this.gen)) / chiN < 1.4 + 2 / (n + 1) ? 1 : 0;
    const ccn = Math.sqrt(cc * (2 - cc) * mueff);
    for (let i = 0; i < n; i++) pc[i] = (1 - cc) * pc[i] + hsig * ccn * yw[i];
    const C = this.C, Cn = Array.from({ length: n }, () => new Float64Array(n));
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      let rmu = 0; for (let k = 0; k < mu; k++) rmu += w[k] * Y[idx[k]][i] * Y[idx[k]][j];
      Cn[i][j] = (1 - c1 - cmu) * C[i][j] + c1 * (pc[i] * pc[j] + (1 - hsig) * cc * (2 - cc) * C[i][j]) + cmu * rmu;
    }
    this.C = Cn; this.m = m;
    this.sigma *= Math.exp((cs / damps) * (psn / chiN - 1));
    const e = eigSym(Cn);
    this.B = e.vectors; this.D = Float64Array.from(e.values, v => Math.sqrt(Math.max(v, 1e-20)));
    this.hist.push(F[idx[0]]); this.asked = null;
    return { gen: this.gen, evals: this.evals, best: this.best.f, sigma: this.sigma, f: F, step: this.sigma * Math.max(...this.D) };
  }
  toJSON() {
    const A = (a) => Array.from(a), M = (m) => m.map(A);
    return { n: this.n, lam: this.lam, sigma0: this.sigma0, m: A(this.m), sigma: this.sigma, C: M(this.C), B: M(this.B), D: A(this.D), pc: A(this.pc), ps: A(this.ps), gen: this.gen, evals: this.evals,
      best: this.best, hist: this.hist, seed: this.seed, rng: { s: A(this.rng.s), n: this.rng._n }, asked: this.asked ? { X: M(this.asked.X), Y: M(this.asked.Y) } : null };
  }
  static fromJSON(j) {
    const c = new Cma(j.m, j.sigma0, { lambda: j.lam, seed: j.seed }), F = (a) => Float64Array.from(a), M = (m) => m.map(F);
    c.m = F(j.m); c.sigma = j.sigma; c.C = M(j.C); c.B = M(j.B); c.D = F(j.D); c.pc = F(j.pc); c.ps = F(j.ps); c.gen = j.gen; c.evals = j.evals; c.best = j.best; c.hist = j.hist.slice();
    c.rng.s = Uint32Array.from(j.rng.s); c.rng._n = j.rng.n; c.asked = j.asked ? { X: M(j.asked.X), Y: M(j.asked.Y) } : null;
    return c;
  }
}

// ------------------------------------------------------------------------------------------------ one stage of a fit
/**
 * box {name: [lo, hi]}, start {name: value}, fixed {name: value} (set on every replay, not searched)
 * evaluate(list of values) -> Promise of [{force: {rel}, slide: {rel}, …}], one replay each, in the same order
 * generations, lambda, sigma0, seed, slideWeight
 * noise: the replay's own noise in the objective (checks.js 'noise'); patience: generations in a row that may gain less
 * state: what an earlier call handed to onGeneration, to go on from it
 * onGeneration(state, info): after the start and after every generation. state is JSON: save it.
 * -> {fitted, best (with fixed), J, force_rel, slide_rel, evaluations, generations, message, state}
 */
export async function fitStage({ name = 'fit', box, start, fixed = {}, evaluate, generations = 6, lambda = 8, sigma0 = 0.25, seed = 1, slideWeight = 0.5, noise = 0, patience = 2, tolX = 1e-3, state = null, onGeneration = null }) {
  const keys = Object.keys(box);
  const run = async (X) => {
    const R = await evaluate(X.map(x => ({ ...fixed, ...decode(box, x) })));
    return X.map((x, i) => { const r = R[i], J = objective(r, slideWeight) + boxPenalty(x); return { J, force_rel: r.force.rel, slide_rel: r.slide.rel, bend_rel: r.bend ? r.bend.rel : null, values: decode(box, x), seconds: r.run ? r.run.seconds : null }; });
  };
  let S = state;
  if (!S) {
    const x0 = encode(box, start), [e0] = await run([x0]);
    S = { name, keys, box, fixed, slideWeight, noise, generations, log: [{ eval: 1, gen: 0, ...e0 }], best: { ...e0 }, bestByGen: [e0.J], cma: new Cma(x0, sigma0, { lambda, seed }).toJSON(), message: '' };
    if (onGeneration) await onGeneration(S, { gen: 0, best: S.best.J, sigma: sigma0, evals: 1 });
  }
  const cma = Cma.fromJSON(S.cma);
  S.message = '';
  while (cma.gen < generations) {
    const X = cma.ask(), E = await run(X), g = cma.tell(E.map(e => e.J));
    E.forEach((e) => { S.log.push({ eval: S.log.length + 1, gen: cma.gen, ...e }); if (e.J < S.best.J) S.best = { ...e }; });
    S.bestByGen.push(S.best.J); S.cma = cma.toJSON();
    // stop rules: the step is small; or the last `patience` generations together gained less than the replay's noise
    const b = S.bestByGen, gained = b.length > patience ? b[b.length - 1 - patience] - b[b.length - 1] : Infinity;
    if (g.step < tolX) S.message = 'the step is below its tolerance';
    else if (noise > 0 && gained < noise) S.message = `the last ${patience} generations gained ${gained.toFixed(4)}, less than the replay's noise ${noise.toFixed(4)}`;
    if (onGeneration) await onGeneration(S, { gen: cma.gen, best: S.best.J, sigma: g.sigma, evals: S.log.length, gained });
    if (S.message) break;
  }
  if (!S.message) S.message = `${generations} generations done`;
  return { stage: name, box, start, fixed, fitted: S.best.values, best: { ...fixed, ...S.best.values }, J: S.best.J, force_rel: S.best.force_rel, slide_rel: S.best.slide_rel, evaluations: S.log.length, generations: cma.gen, message: S.message, state: S };
}

// ------------------------------------------------------------------------------------------------ does the test hold a value?
/** the classes of heldCheck from its sensitivities and a noise of the replay: -> {held, thresholds} */
export function heldClasses(sens, noise = 0) {
  const mod = Math.max(0.02, 2 * noise), firm = Math.max(0.05, 4 * noise), held = {};
  for (const [k, q] of Object.entries(sens)) { const d = Math.max(q.minus20, q.plus25); held[k] = d >= firm ? 'firmly' : d >= mod ? 'moderately' : 'not held'; }
  return { held, thresholds: { moderately: mod, firmly: firm } };
}
/** each number of `values` × 0.8 and × 1.25, the others as they are, against the set itself.
 *  -> {J0, held: {name: 'firmly' | 'moderately' | 'not held'}, sens: {name: {minus20, plus25}}}
 *  'not held' when neither change moves the objective by more than max(0.02, 2 × noise); 'firmly' from max(0.05, 4 × noise) */
export async function heldCheck({ values, evaluate, slideWeight = 0.5, noise = 0, skip = ['rot_friction'] }) {
  const keys = Object.keys(values).filter(k => typeof values[k] === 'number' && !skip.includes(k));
  const jobs = [values, ...keys.flatMap(k => [0.8, 1.25].map(f => ({ ...values, [k]: k.startsWith('activation') ? Math.min(values[k] * f, 1) : values[k] * f })))];
  const R = await evaluate(jobs), J0 = objective(R[0], slideWeight), held = {}, sens = {};
  keys.forEach((k, i) => { const lo = objective(R[1 + 2 * i], slideWeight) - J0, hi = objective(R[2 + 2 * i], slideWeight) - J0; sens[k] = { minus20: +lo.toFixed(4), plus25: +hi.toFixed(4) }; });
  return { J0, sens, base: R[0], ...heldClasses(sens, noise) };
}

// ------------------------------------------------------------------------------------------------ the parameter file
const r4 = (v) => (typeof v === 'number' ? +v.toPrecision(4) : v);
/** the parameter file of a fit. sceneJSON: the scene after the values were applied (scene.toJSON()).
 *  It does not depend on the weave shape: material, lath section, contact and beam values, how the fit went, under which
 *  conditions, and which solver made it (app: the entry of sources.json for Simulate; subdivisions: the weave's subdivisions per lattice edge). */
export function calibrationDoc({ name, values, sceneJSON, material = null, held = null, fit = {}, conditions = [], status = 'provisional', app = null, checks = null }) {
  const j = sceneJSON, v = Object.fromEntries(Object.entries(values).map(([k, x]) => [k, r4(x)]));
  return {
    format: 'weave-calibration', version: 2, name, status,
    material: { name: material, E: j.material.E, G: j.material.G, density: j.material.density },
    section: { width: j.section.width, height: j.section.height }, units: j.units,
    values: { E: j.material.E, G: j.material.G, density: j.material.density, ...v },
    contact: Object.fromEntries(['mu', 'torsion_factor', 'strength', 'stick_strength', 'rot_friction', 'rot_factor'].map(k => [k, j.contact[k]])),
    beam: j.beam.mode === 'advanced' ? Object.fromEntries(['mode', 'activation_flat', 'activation_edge', 'activation_twist', 'stiffness_flat', 'stiffness_edge', 'stiffness_twist'].map(k => [k, j.beam[k]])) : { mode: j.beam.mode, activation: j.beam.activation, stiffness: j.beam.stiffness },
    held, fit, conditions,
    solver: { app, backend: 'CPU', subdivisions: j.weave ? (j.weave.subdivisions ?? null) : null, iterations: fit.replay ? fit.replay.step_iter ?? null : null,
      note: 'strength and stick_strength are numerical values of this solver and this discretisation. They carry over to another scene only with the same subdivisions.' },
    checks,
    written: new Date().toISOString().slice(0, 10),
  };
}
