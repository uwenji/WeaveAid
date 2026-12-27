// Commands 12 to 15: Simulate. The lath, supports and loads, run, results. A scene has units of its own: here everything
// is turned into cm, mm, N, GPa on the way in and out.
import { W, front, newest, widest, older, shot, keep, cm, round, until, sleep, Yes } from './run.js';
import { discStore } from '../shared/disc-store.js';
import { nodeQuats } from '../simulate/js/model.js';
import { toFrame } from '../simulate/js/quat.js';
import { fkey } from '../simulate/js/topology.js';

const A_ = (m) => m.WS.app.A, U = (m) => A_(m).scene.units;
const toCm = (m) => 100 * U(m).L, toN = (m) => U(m).F;                                  // scene length → cm, scene force → N
const fire = (e, t = 'change') => e.dispatchEvent(new Event(t, { bubbles: true }));
const bind = (m, path, v) => { const e = m.root.querySelector(`[data-bind="${path}"]`); if (e.type === 'checkbox') e.checked = !!v; else e.value = v; fire(e, e.type === 'range' ? 'input' : 'change'); };
const redraw = (m) => { m.WS.app.refreshOverlays(); m.WS.app.updateSummaries(); };

// ------------------------------------------------------------------ what a scene holds that a new one would drop
const first = new WeakMap();                                                            // scene object → its supports and loads when a command saw it first
const work = (A) => JSON.stringify([A.scene.anchors, A.scene.loads, A.scene.floor, A.scene.weave.flip_knots, A.scene.extra?.fastened || []]);
const files = new Map();                                                                // the same of the example with this name
async function seen(m) {
  const A = A_(m); if (first.has(A.scene)) return; first.set(A.scene, work(A));
  if (!files.has(A.sceneName)) { files.set(A.sceneName, null); try { const { examples } = await import('../shared/examples.js'), x = (await examples()).scenes.find((s) => s.file.split('/').pop() === `${A.sceneName}.json`); if (x) { const sc = m.WS.app.Scene.fromJSON(await (await fetch(x.url)).json(), A.sceneName); files.set(A.sceneName, JSON.stringify([sc.anchors, sc.loads, sc.floor, sc.weave.flip_knots, sc.extra?.fastened || []])); } } catch { /* not an example */ } }
  if (files.get(A.sceneName)) first.set(A.scene, files.get(A.sceneName));                // changes made by hand before Claude was connected count as well
}
const touched = (m) => { const A = A_(m); return first.has(A.scene) ? first.get(A.scene) !== work(A) : A.scene.loads.point.length > 0; };
const snapshot = (m) => { const A = A_(m); return { name: `${A.sceneName}.json`, scene: A.scene.toJSON(), meshName: A.meshName, meshBytes: A.meshBytes.slice() }; };
/** work in Simulate is kept before it goes; without a yes the command stops here */
export function guard(m, replace, what, or) {
  const A = A_(m); if (!A.scene || !touched(m)) return null;
  if (!replace) throw new Yes(`${what} replaces the scene in Simulate, with the supports and loads that were set there.`, { would_lose: { scene: A.sceneName, ...supportsAndLoads(m) }, ...(or ? { or } : {}) });
  return keep('scene', A.sceneName, { snapshot: snapshot(m) });
}
export function restore(m, { name, scene, meshName, meshBytes }) { const app = m.WS.app; app.setScene(app.Scene.fromJSON(scene, name.replace(/\.json$/, '')), meshBytes, meshName, { keepCamera: true }); first.set(app.A.scene, '-'); }
export async function example(m, url) { const A = A_(m), was = A.scene; await m.WS.app.loadExample(url); if (A.scene === was) throw new Error('The scene could not be opened.'); await seen(m); }
export async function filesIn(m, list) {
  const A = A_(m), was = A.scene, old = A.topo && was ? snapshot(m) : null, saw = first.get(was);
  let bad = false; try { await m.WS.app.readFileList(list); } catch { bad = true; }
  if (bad || (A.scene !== was && (!A.topo || A.model?.scene !== A.scene))) {                        // it broke half way: the scene that was there comes back
    if (A.scene !== was && old) { restore(m, old); if (saw !== undefined) first.set(A.scene, saw); }
    throw new Error('This file is not a scene WeaveAid can read: its supports, loads or lattice do not fit together. The scene that was open is still there.');
  }
  if (A.scene === was) throw new Error('The scene could not be opened. Its lattice file has to lie beside it, with the name the scene gives.'); await seen(m);
}
export { filesIn as files };

/** Simulate in front, with the newest lattice and the joints of Assemble. For the options see newest() in run.js */
async function ready(ctx, o = {}) {
  const w = W(); if (w.M.simulate?.ready) await seen(w.M.simulate);
  const { m, taken, kept, half } = await newest('simulate', ctx, { guard: (x) => { if (touched(x)) throw new Error(`Simulate still shows ${A_(x).sceneName} with the supports and loads that were set there, and there is a newer lattice (${w.store.lattice.name}). Ask the person which one to use. For the newer one: weaveaid_set_lath with replace: true (this scene is kept). For this one: the person presses "Keep this one" in Simulate.`); }, ...o });
  if (!A_(m).model) throw new Error('Simulate has no lattice it can calculate.'); await seen(m);
  if (discStore.stale('simulate') && discStore.record?.source !== 'simulate') { const b = m.root.querySelector('#sec-disc [data-act="update"]'); if (b) { b.click(); await sleep(300); } }
  return { m, extra: taken ? { took_lattice: taken } : {}, notes: [...(half ? ['the lattice was still growing: this is the lattice of that moment'] : []), ...(kept ? ['the person chose to keep this lattice here, though a newer one exists'] : [])] };
}

// ------------------------------------------------------------------ the laths of Simulate and the strands of Assemble
let named = {};                                                                         // the last answer, for this lattice and this plan
/** Simulate and Assemble number their laths each in its own way: { of: lath → 'S4', pieces(lath, node) } where both hold the same lattice */
function strands(m) {
  const w = W(), a = w.M.assemble, held = w.store.held, A = A_(m), S = a?.ready && a.WS.app?.S, T = A.topo; if (!S?.plan || S.pattern !== 'hex' || held.assemble === undefined || held.assemble !== held.simulate) return null;
  if (named.topo === T && named.plan === S.plan) return named.answer;
  const k = toCm(m), M = A.mesh, V = S.w.V, n = V.length / 3, grid = 0.2 * (m.disc.edge() || 1), cell = new Map(), key = (x, y, z) => `${x},${y},${z}`, q = (v) => Math.floor(v / grid);
  for (let i = 0; i < n; i++) cell.set(key(...[0, 1, 2].map((c) => q(V[3 * i + c] * S.scale))), i);
  const near = (P) => { let best = -1, d = grid; const g = P.map(q); for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) { const i = cell.get(key(g[0] + x, g[1] + y, g[2] + z)); if (i === undefined) continue; const e = Math.hypot(...P.map((p, c) => p - V[3 * i + c] * S.scale)); if (e < d) { d = e; best = i; } } return best; };
  const site = Array.from({ length: M.nV }, (_, i) => near([0, 1, 2].map((c) => M.V[3 * i + c] * k))), edge = new Map(S.w.edges.map(([x, y], e) => [Math.min(x, y) * n + Math.max(x, y), e]));
  const knot = (e) => { const x = site[M.E[2 * e]], y = site[M.E[2 * e + 1]]; return x < 0 || y < 0 ? undefined : edge.get(Math.min(x, y) * n + Math.max(x, y)); };
  // two knots in a row belong to one strand only (they are two sides of one triangle): so each lath finds its strand, and each of its knots the place on it
  const two = (x, y) => Math.min(x, y) * S.w.edges.length + Math.max(x, y), row = new Map(), alone = new Map();
  S.w.strands.forEach((s, si) => { const K = s.knots.length; if (K === 1) alone.set(s.knots[0], si); for (let i = 0; i < (s.closed ? K : K - 1); i++) row.set(two(s.knots[i], s.knots[(i + 1) % K]), [si, i, s.knots[i]]); });
  const own = T.strands.map((s) => {
    const L = s.edges.map(knot); if (L.some((x) => x === undefined)) return null; if (L.length === 1) return alone.has(L[0]) ? { si: alone.get(L[0]), at: 0, way: 1 } : null;
    const hit = L.slice(0, s.closed ? L.length : -1).map((x, j) => row.get(two(x, L[(j + 1) % L.length]))); if (hit.some((h) => !h || h[0] !== hit[0][0])) return null;
    const [si, i, x] = hit[0]; return x === L[0] ? { si, at: i, way: 1 } : { si, at: i + 1, way: -1 };
  });
  const answer = { of: own.map((x) => (x ? `S${S.plan.label[x.si]}` : null)), pieces: (s, node) => {
    const O = own[s]; if (!O) return null; const K = S.w.strands[O.si].knots.length, ring = S.w.strands[O.si].closed, mod = (v) => ((v % K) + K) % K;
    // the joint as a place between the knots of the lath, then on the strand of Assemble
    const N = T.strands[s].edges.map((_, j) => T.knotNode.get(fkey(s, j))), r = node - A.model.st.nodeOffset[s]; let j = 0; while (j + 1 < N.length && N[j + 1] <= r) j++;
    const next = j + 1 < N.length ? N[j + 1] : N[0] + (A.model.st.nodeOffset[s + 1] ?? A.model.st.n) - A.model.st.nodeOffset[s], u = O.at + O.way * (j + (next > N[j] ? Math.min(1, Math.max(0, (r - N[j]) / (next - N[j]))) : 0));
    // the pieces one after the other along the strand; two neighbours meet in the middle of what they share, or of the gap between them
    const L = S.plan.pieceList.filter((p) => p.strand === O.si), run = L.find((p) => p.knots.length > 1), way = run && mod(run.knots[1] - run.knots[0]) === 1 ? 1 : -1, P = L.map((p) => ({ p, a: way > 0 ? p.knots[0] : p.knots.at(-1), n: p.knots.length })).sort((x, y) => x.a - y.a);
    let best = null, d = 1.01; P.forEach((x, i) => { if (i === P.length - 1 && !ring) return; const y = P[(i + 1) % P.length], b = y.a + (i === P.length - 1 ? K : 0), g = mod((x.a + x.n - 1 + b) / 2 - u), e = ring ? Math.min(g, K - g) : Math.abs((x.a + x.n - 1 + b) / 2 - u); if (e < d) { d = e; best = way > 0 ? [x.p.label, y.p.label] : [y.p.label, x.p.label]; } });
    return best;
  } };
  named = { topo: T, plan: S.plan, answer }; return answer;
}
const who = (m, s) => { const n = strands(m)?.of[s]; return { lath: s, ...(n ? { in_assemble: n } : {}) }; };

// ------------------------------------------------------------------ reading
const at = (m, i) => { const st = A_(m).model.st, k = toCm(m); return [0, 1, 2].map((c) => cm(st.X[3 * i + c] * k)); };
const pending = (m) => m.WS.app.pending();                                              // the scene was changed since the solver last took it over: "converged" is of before
export function lath(m) {
  const sc = A_(m).scene, Pa = U(m).stress, mm = 1000 * U(m).L, st = A_(m).model?.st, of = (g) => ({ E_GPa: round(g.material.E * Pa / 1e9), G_GPa: round(g.material.G * Pa / 1e9), density_kg_m3: round(g.material.density), width_mm: round(g.section.width * mm), thickness_mm: round(g.section.height * mm) });
  const n = (g) => { let c = 0; for (let s = 0; s < (st?.S || 0); s++) c += sc.strandGroup(s) === g; return c; };
  return { ...of(sc), friction: round(sc.contact.mu), knots_locked: !!sc.contact.locked, ...(sc.hybrid.enabled ? { these_are: `lath group 1, ${n(1)} laths`, other_groups: Array.from({ length: sc.nGroups - 1 }, (_, i) => ({ group: i + 2, laths: n(i + 2), ...of(sc.group(i + 2)) })) } : {}) };
}
/** a force given in the axes of the lath at a node, in x, y, z */
const turned = (Q, i, F) => { const r = toFrame(Q, 4 * i); return [0, 1, 2].map((c) => r[c] * F[0] + r[3 + c] * F[1] + r[6 + c] * F[2]); };
/** the sum of what is put on the structure, in scene units (loads.total is filled by the solver on the processor only) */
function applied(A) {
  const D = A.model.loads, L = [0, 0, 0]; D.const.forEach((v, i) => { L[i % 3] += v; });
  if (D.pointLocal.length) { const Q = nodeQuats(A.model.st); for (const [i, F] of D.pointLocal) turned(Q, i, F).forEach((v, c) => { L[c] += v; }); }
  return L;
}
/** how many knots these places on laths are: at a knot there are two */
const knotCount = (A, keys) => new Set(keys.map((k) => A.topo.frameToKnot.get(k) ?? `end ${k}`)).size;
const AXES = ['x', 'y', 'z'], heldIn = (f) => { const p = AXES.filter((_, i) => f[i]), t = AXES.filter((_, i) => f[3 + i]); return p.length === 3 && t.length === 3 ? 'fixed' : p.length === 3 && !t.length ? 'pinned' : [p.length ? `held in ${p.join(' and ')} only` : 'free to move', ...(t.length ? [`cannot turn about ${t.join(' and ')}`] : [])].join(', '); };
/** knots held by hand cannot be named by a place: their positions */
const byHand = (a) => a.select.type === 'knots' && !/^(ground ring|lowest|top)$|cm$/.test(a.name || '');
function knotsOf(m, a, place) {
  const A = A_(m), ids = a.select.ids, one = new Map(ids.map((f) => [A.topo.frameToKnot.get(fkey(f[0], f[1])) ?? `end ${f}`, f])), P = [...one.values()].map(place).filter(Boolean), o = { knots: one.size }; if (!byHand(a) || !P.length) return o;
  if (P.length <= 12) return { ...o, at_cm: P }; const lo = [0, 1, 2].map((c) => Math.min(...P.map((p) => p[c]))), hi = [0, 1, 2].map((c) => Math.max(...P.map((p) => p[c]))); return { ...o, from_cm: lo, to_cm: hi };
}
const WHERE = { boundary: 'rim', all_ends: 'lath ends', all_start: 'lath ends (starts)', all_end: 'lath ends (ends)', strand: 'one lath', frame: 'one knot', region: 'knots around a point' };
const frames = (m) => { const st = A_(m).model.st, fs = m.WS.app.fsplit; return [...st.nodeFrameIds].map(([k, i]) => ({ frame: fs(k), i, p: [st.X[3 * i], st.X[3 * i + 1], st.X[3 * i + 2]] })); };
const nothing = (m, type) => { const T = A_(m).topo; return type === 'all_start' ? !T.startFrames().length : type === 'all_end' ? !T.endFrames().length : type === 'all_ends' ? !T.startFrames().length && !T.endFrames().length : type === 'boundary' ? !T.boundaryFrames().length : false; };
export function supportsAndLoads(m) {
  const A = A_(m), sc = A.scene, F = toN(m), all = frames(m), Q = nodeQuats(A.model.st), place = (f) => { const x = all.find((q) => q.frame[0] === f[0] && q.frame[1] === f[1]); return x ? at(m, x.i) : null; }, L = sc.loads;
  return {
    supports: sc.anchors.map((a, i) => ({ n: i + 1, where: a.name || WHERE[a.select.type] || (a.select.type === 'knots' ? 'single knots' : a.select.type), ...(a.select.type === 'knots' ? knotsOf(m, a, place) : {}), ...(a.select.type === 'frame' ? { at_cm: place(a.select.id) } : {}), fix: heldIn(a.fix), ...(nothing(m, a.select.type) ? { holds: 'nothing: this shape has none' } : {}) })),
    loads: L.point.map((q, i) => { const f = q.frame || q.id, x = q.space === 'local' && f ? all.find((y) => y.frame[0] === f[0] && y.frame[1] === f[1]) : null, v = (x ? turned(Q, x.i, q.F) : q.F || [0, 0, 0]).map((y) => y * F), n = Math.hypot(...v); return { n: i + 1, at_cm: f ? place(f) : null, newton: round(n), direction: v.map((x) => round(x / (n || 1), 2)) }; }),
    self_weight: !!L.gravity.enabled, spread_kN_m2: L.udl.enabled ? round(Math.hypot(...(L.udl.q || [0, 0, 0])) * (L.udl.per === 'length' ? A.model.loads.trib.reduce((a, v) => a + v, 0) / Math.max(1e-12, A.mesh.area()) : 1) * U(m).stress / 1000) : 0, ...((q) => { const n = Math.hypot(...q); return L.udl.enabled && n > 0 && -q[2] < 0.999 * n ? { spread_direction: q.map((v) => round(v / n, 2)) } : {}; })(L.udl.q || [0, 0, 0]), ground: !!sc.floor.enabled,
  };
}
function balance(m) {
  const A = A_(m), r = A.model.results(), F = toN(m), L = applied(A), S = [0, 0, 0], G = r.floor ? [...r.floor.sum] : [0, 0, 0];
  let big = 0, bi = null; for (const [k, v] of r.reactions) { for (let c = 0; c < 3; c++) S[c] += v[c]; const f = Math.hypot(v[0], v[1], v[2]); if (f > big) { big = f; bi = k; } }
  const un = L.map((v, c) => v + S[c] + G[c]), total = Math.hypot(...L);
  return { loads_N: L.map((v) => round(v * F)), supports_N: S.map((v) => round(v * F)), ...(r.floor ? { ground_N: G.map((v) => round(v * F)) } : {}), largest_support_N: round(big * F), at_cm: bi != null ? (() => { const x = A.model.st.nodeFrameIds.get(bi); return x != null ? at(m, x) : null; })() : null, held_knots: knotCount(A, [...r.reactions.keys()]), unbalanced_percent: total > 0 ? round(100 * Math.hypot(...un) / total) : null };
}
function movement(m) {
  const A = A_(m), st = A.model.st, r = A.model.results(), k = toCm(m); let best = 0, b = 0; for (let i = 0; i < st.n; i++) { const d = Math.hypot(r.disp[3 * i], r.disp[3 * i + 1], r.disp[3 * i + 2]); if (d > best) { best = d; b = i; } }
  const all = frames(m), loads = A.scene.loads.point.map((q, i) => { const f = q.frame || q.id, x = f && all.find((y) => y.frame[0] === f[0] && y.frame[1] === f[1]); return x ? { load: i + 1, moved_cm: [0, 1, 2].map((c) => cm(r.disp[3 * x.i + c] * k)), down_cm: cm(-r.disp[3 * x.i + 2] * k) } : null; }).filter(Boolean), zero = A.protocol?.phase || A.protocol?.last;
  return { measured_from: zero ? `the shape at iteration ${zero.end == null || zero.stopped ? zero.i0 : zero.end}, taken as zero` : 'the woven shape as drawn: this includes how the weave settles by itself, not only what the loads do', largest_cm: cm(best * k), vector_cm: [0, 1, 2].map((c) => cm(r.disp[3 * b + c] * k)), at_cm: at(m, b), ...who(m, st.nodeStrand[b]), ...(loads.length ? { at_the_loads: loads } : {}) };
}
function moments(m) {
  const A = A_(m), st = A.model.st, s = A.model.results().segment, Ncm = toN(m) * toCm(m), F = toN(m);
  const top = (key, f, unit) => { let j = 0; s[key].forEach((v, i) => { if (Math.abs(v) > Math.abs(s[key][j])) j = i; }); return { [unit]: round(s[key][j] * f), ...who(m, st.segStrand[j]), at_cm: at(m, st.segI0[j]) }; };
  return { bending_flat: top('Mx', Ncm, 'N_cm'), bending_edgewise: top('My', Ncm, 'N_cm'), torsion: top('T', Ncm, 'N_cm'), pull_or_push: { ...top('N', F, 'N'), sign: 'plus pulls, minus pushes' } };
}
function knots(m) { const A = A_(m), k = A.model.results().knot, mx = (a) => a.reduce((q, v) => Math.max(q, Math.abs(v)), 0), F = toN(m); return { largest_press_N: round(mx(k.Fn) * F), largest_friction_N: round(mx(k.Ft) * F), largest_slide_cm: cm(mx(k.slip) * toCm(m)), sliding_now: k.state.reduce((n, v) => n + (v > 0), 0), of: k.state.length }; }
function joints(m) {
  const A = A_(m), st = A.model.st; if (A.running || A.dirty.results || !A.results) A.results = A.model.results();   // the joints read the last results the app drew
  const M = m.disc.moments?.('Mx'); if (!M || !M.rows.length) return { joints: 0, note: 'no joints: plan the weaving in Assemble first (weaveaid_plan), the joints come from there' };
  const node = (r) => { const s = r.s / toCm(m); let i = st.nodeOffset[r.lath], u = 0; for (let j = 0; j < st.m && u < s; j++) if (st.segStrand[j] === r.lath) { if (u + st.l0[j] / 2 >= s) break; u += st.l0[j]; i = st.segI1[j]; } return i; };
  const f = toN(m) * toCm(m), late = discStore.stale('simulate') || discStore.stale('assemble'), P = late ? null : strands(m), pair = (r) => P?.pieces(r.lath, node(r)), hard = M.rows.slice(0, 8);
  return { joints: M.rows.length, ...(late ? { note: discStore.stale('simulate') ? 'the weaving was planned again since: these are the joints of the earlier plan. weaveaid_run takes the new ones' : 'the joints were changed in Simulate: the plan of Assemble still has the earlier ones' } : hard.some((r) => !pair(r)) ? { note: 'where between is missing, the plan of Assemble has no joint at that place' } : {}), solved: M.solved, ...(M.solved ? { largest_bending_in_structure_N_cm: round(M.top * f), hardest: hard.map((r) => ({ joint: r.id, ...who(m, r.lath), ...((p) => (p ? { between: p } : {}))(pair(r)), at_cm: at(m, node(r)), along_lath_cm: cm(r.s), bending_N_cm: round(r.peak * f), percent_of_largest: Math.round(100 * r.share) })) } : {}) };
}
const progress = (m) => { const A = A_(m), st = A.model.st; return { running: !!A.running, iteration: st.iteration, converged: !!A.model.converged && !pending(m), residual: Number.isFinite(st.residual) ? round(st.residual, 2) : null, tolerance: round(A.scene.solver.tol, 2) }; };
export function summary(m) {
  const A = A_(m), L = supportsAndLoads(m);
  return { scene: A.sceneName, lattice: A.meshName.split('/').pop(), sites: A.mesh.nV, laths: A.model.st.S, knots: A.model.st.K, size_cm: (() => { const b = A.mesh.bbox(); return b.hi.map((v, i) => cm((v - b.lo[i]) * toCm(m))); })(), lath: lath(m), supports: L.supports.length, loads: L.loads.length, self_weight: L.self_weight, ...progress(m) };
}

// ------------------------------------------------------------------ 12 the lath
async function setLath(args, ctx) {
  const given = Object.keys(args).filter((k) => k !== 'replace').length, put = (m) => {
    const u = U(m), g = m.$('sel-group'), was = A_(m).scene.hybrid.enabled && g.value !== '1' ? g.value : null; if (was) { g.value = '1'; fire(g); }   // with lath groups: the first one, which is what this command reads
    if (args.E_GPa != null) bind(m, 'material.E', args.E_GPa * 1e9 / u.stress); if (args.G_GPa != null) bind(m, 'material.G', args.G_GPa * 1e9 / u.stress); if (args.density_kg_m3 != null) bind(m, 'material.density', args.density_kg_m3);
    if (args.width_mm != null) bind(m, 'section.width', args.width_mm / 1000 / u.L); if (args.thickness_mm != null) bind(m, 'section.height', args.thickness_mm / 1000 / u.L);
    if (args.friction != null) bind(m, 'contact.mu', args.friction); if (args.knots_locked != null) bind(m, 'contact.locked', args.knots_locked);
    if (was) { g.value = was; fire(g); }
  };
  let before = null, early = false, k = null;                                           // a newer lattice is only taken when the laths fit it: a width goes first then
  const { m, extra, notes } = await ready(ctx, {
    fits: (lat) => args.width_mm != null && (widest(lat) == null || args.width_mm <= widest(lat)), ...(args.width_mm != null ? { before: (x) => { before = lath(x); put(x); early = true; } } : {}),
    guard: (x, lat) => { k = guard(x, args.replace, `The newest lattice (${lat.name}, ${lat.sites} sites)`, 'to go on with the scene that is there, the person presses "Keep this one" in Simulate'); },
  }); if (k) notes.push(`the scene that was here is kept as ${k}`); before ??= lath(m); if (!early && given) put(m);
  await until(() => !A_(m).busy, 30, ctx); await sleep(120);
  const a = m.disc.edge(), now = lath(m);
  if (a > 0 && now.width_mm / 10 > 0.5 * a) notes.push(`the lath is ${now.width_mm} mm wide and the edge a is ${cm(a)} cm: too wide to weave`);
  if (args.E_GPa != null && args.G_GPa == null) notes.push(`G stays at ${now.G_GPa} GPa: give it as well if the material changed`);
  if (given && now.other_groups) notes.push('this changed lath group 1 only: the other groups keep their own values');
  return { data: { lath: now, lattice: A_(m).meshName.split('/').pop(), ...extra, ...(given ? { before } : {}), ...(notes.length ? { notes } : {}) }, said: given ? `${now.width_mm} × ${now.thickness_mm} mm` : 'read' };
}

// ------------------------------------------------------------------ 13 supports and loads
function find(m, { place, at_cm, within_cm }, edge) {
  const F = frames(m), k = toCm(m), low = F.reduce((a, b) => (b.p[2] < a.p[2] ? b : a)), high = F.reduce((a, b) => (b.p[2] > a.p[2] ? b : a));
  if (at_cm) {
    const d = (q) => Math.hypot(...at_cm.map((v, c) => q.p[c] * k - v)), near = F.reduce((a, b) => (d(b) < d(a) ? b : a)); if (d(near) > 3 * edge) throw new Error(`There is no knot near ${at_cm.join(', ')} cm: the nearest is at ${at(m, near.i).join(', ')} cm. weaveaid_look about: cells lists positions.`);
    return within_cm ? F.filter((q) => d(q) <= within_cm).concat(near).filter((q, i, L) => L.indexOf(q) === i) : [near];
  }
  if (place === 'top') return [high]; if (place === 'lowest') return [low];
  if (place === 'ground ring') { const h = within_cm ?? 0.5 * edge; return F.filter((q) => (q.p[2] - low.p[2]) * k <= h); }
  return null;
}
async function supports(args, ctx) {
  const { m, extra, notes: told } = await ready(ctx), app = m.WS.app, A = app.A, sc = A.scene, u = U(m), F = toN(m), $ = m.$, before = supportsAndLoads(m), given = Object.keys(args).filter((k) => k !== 'picture');
  const edge = m.disc.edge() || toCm(m) * (A.mesh.bbox().hi[2] - A.mesh.bbox().lo[2]) / 10, bad = [];
  const plan = (args.add_supports || []).map((x) => {                                    // everything is checked before anything changes
    if (!x.place === !x.at_cm) throw new Error('Give each support a place or at_cm.');
    const fix = x.fix === 'fixed' ? [1, 1, 1, 1, 1, 1] : [1, 1, 1, 0, 0, 0];
    if (x.place === 'rim') { if (!A.topo.boundaryFrames().length) throw new Error('This shape is closed: it has no rim. Use the ground ring.'); return [{ type: 'boundary' }, fix, 'rim']; }
    if (x.place === 'lath ends') { if (!A.topo.startFrames().length && !A.topo.endFrames().length) throw new Error('The laths of this shape are rings: there are no lath ends. Use the ground ring.'); return [{ type: 'all_ends' }, fix, 'lath ends']; }
    const L = find(m, x, edge); return [{ type: 'knots', ids: L.map((q) => q.frame) }, fix, x.place || `${x.within_cm ? `within ${x.within_cm} cm of` : 'near'} ${x.at_cm.join(', ')} cm`];
  });
  const loads = (args.add_loads || []).map((x) => { if (!x.place === !x.at_cm) throw new Error('Give each load a place or at_cm.'); const d = x.direction || [0, 0, -1], n = Math.hypot(...d); if (!(n > 0)) throw new Error('The direction of a load cannot be 0, 0, 0.'); return [find(m, { place: x.place, at_cm: x.at_cm }, edge)[0].frame, d.map((v) => v / n * x.newton / F)]; });
  const off = (what, list) => { if (what == null) return; if (what === 'all') { list.splice(0); return; } for (const i of what) if (i > list.length) throw new Error(`There is no number ${i}: the list has ${list.length}.`); for (const i of [...new Set(what)].sort((a, b) => b - a)) list.splice(i - 1, 1); };
  for (const [w, L] of [[args.remove_supports, sc.anchors], [args.remove_loads, sc.loads.point]]) if (Array.isArray(w)) for (const i of w) if (i > L.length) throw new Error(`There is no number ${i}: the list has ${L.length}.`);
  const gone = args.remove_supports === 'all' ? sc.anchors : (args.remove_supports || []).map((i) => sc.anchors[i - 1]), k = gone.some(byHand) ? keep('scene', A.sceneName, { snapshot: snapshot(m) }) : null;
  off(args.remove_supports, sc.anchors); off(args.remove_loads, sc.loads.point);
  for (const [sel, fix, name] of plan) { sc.addAnchor(sel, fix, name); try { redraw(m); } catch { sc.anchors.pop(); redraw(m); bad.push(name); } }
  for (const [f, v] of loads) sc.addPointLoad(f, v, 'world');
  if (args.self_weight != null || args.spread_kN_m2 != null) {
    if (args.self_weight != null) $('ck-grav').checked = args.self_weight;
    if (args.spread_kN_m2 != null) { $('ck-udl').checked = args.spread_kN_m2 > 0; if (args.spread_kN_m2 > 0) { $('nb-qx').value = 0; $('nb-qy').value = 0; $('nb-qz').value = -args.spread_kN_m2 * 1000 / u.stress; $('sel-udlper').value = 'area'; } }
    fire($('ck-grav'));
  }
  if (args.ground != null) { if ($('ck-floor').checked !== args.ground) { $('ck-floor').checked = args.ground; fire($('ck-floor')); } if (args.ground) { await until(() => !A.busy, 20); $('btn-floorlow').click(); } }
  if (given.length) { redraw(m); await until(() => !A.busy, 20, ctx); await sleep(150); }
  const data = { ...supportsAndLoads(m), ...extra }, notes = [...told, ...bad.map((b) => `the support ${b} could not be set`), ...(k ? [`the scene with the supports that were set by hand is kept as ${k}`] : [])];
  if (!data.supports.some((x) => !x.holds) && !data.ground) notes.push('nothing holds the structure: add a support, or the ground'); if (!data.loads.length && !data.self_weight && !data.spread_kN_m2) notes.push('there is no load yet');
  if (notes.length) data.notes = notes; if (given.length) data.before = before;
  return { data, picture: args.picture === false ? null : await shot(m), said: `${data.supports.length} supports, ${data.loads.length} loads` };
}

// ------------------------------------------------------------------ 14 run
const finer = new WeakMap();                                                             // scene → the tolerance a run lowered: { from, to, of }. It goes back when the scene is another one, or at a new start
async function run(args, ctx) {
  const { m, extra, notes } = await ready(ctx), app = m.WS.app, A = app.A, idle = () => until(() => !A.busy, 30, ctx, 20), before = { iteration: A.model.st.iteration, tolerance: round(A.scene.solver.tol, 2) };
  if (args.pause) { app.stopRun(); await idle(); return { data: { ...progress(m), paused: true }, picture: args.picture === false ? null : await shot(m), said: `paused at ${A.model.st.iteration}` }; }
  const L = supportsAndLoads(m); if (!L.supports.some((x) => !x.holds) && !L.ground) throw new Error('Nothing holds the structure: set a support or the ground first (weaveaid_supports_and_loads).');
  const again = args.from === 'start' || args.from === 'here';
  if (again) {
    app.stopRun(); await idle(); if (args.from === 'start') m.$('btn-reset').click();
    else {
      if (!(A.model.st.iteration > 0)) throw new Error('Nothing is calculated yet, so there is no shape to take as zero: run first.');
      const steps = m.$('nb-zero-steps'), zero = m.$('btn-zero'), was = steps.value, still = () => until(() => !A.busy && !A.running && !A.protocol?.phase, 60, ctx);
      if (A.protocol?.phase) { zero.click(); await sleep(80); await still(); }                       // the person's own Zero is still settling: that ends first
      steps.value = 0; zero.click(); steps.value = was; fire(steps); await sleep(80); await still();  // the number in the field is the person's: it goes back
    }
    await sleep(80);
  }
  const model = A.model, had = A.scene.solver.tol, settled = () => !A.running && model.converged && !pending(m) && model.st.iteration > 0; let cpu = false; const of = () => JSON.stringify([work(A), A.scene.material, A.scene.section]), low = finer.get(A.scene), base = low && had === low.to && (args.from === 'start' || low.of !== of()) ? low.from : had; let tol = args.accuracy === 'quick' ? 2e-3 : Math.min(base, 1e-4);
  if (tol === had && !again && args.accuracy !== 'quick' && settled() && tol > 1.01e-7 && balance(m).unbalanced_percent > 5) {
    tol = +Math.max(1e-7, tol / 10).toPrecision(3); finer.set(A.scene, { from: low?.to === had ? low.from : had, to: tol, of: of() }); cpu = !!A.gpu && tol < 0.99e-5;   // the graphics card has single precision: from here on the app's own "f64 polish"
    notes.push(`the load is small against the forces in the weave itself, so it goes on ten times finer (tolerance ${round(tol, 2)})${cpu ? ', on the processor instead of the graphics card: slower, but exact' : ''}`);
  }
  if (Math.abs(tol / had - 1) > 1e-6 && (args.accuracy || !A.running)) bind(m, 'solver.tol', tol);
  if (cpu) { await idle(); m.$('btn-polish').click(); await until(() => A.running && !A.gpu, 30, ctx); } else if (!A.running && (again || !settled())) { await idle(); app.startRun(); }
  const t0 = performance.now(), i0 = model.st.iteration, wait = args.wait_s ?? 80; let told = 0;
  // without a graphics card to solve on, the app counts 14 ms in every picture it draws; while Claude waits, more is counted in between
  const more = () => { if (A.gpu || !A.running || A.busy || A.runFirst || A.protocol?.phase || A.model !== model) return; const every = Math.max(1, A.scene.solver.live_every | 0), t = performance.now(); while (performance.now() - t < 60 && !model.converged && model.st.iteration < A.runUntil) model.step(Math.min(every, A.runUntil - model.st.iteration)); };
  await until(() => { more(); if (performance.now() - told > 4000) { told = performance.now(); ctx.far?.(`iteration ${A.model.st.iteration}, residual ${round(A.model.st.residual, 2)}`); } return !A.running && !A.busy; }, wait, ctx, 25);
  const s = Math.round((performance.now() - t0) / 1000), p = progress(m); if (A.running) await until(() => !A.busy, 5, null, 10);
  const data = { ...p, seconds: s, iterations_done: A.model.st.iteration - i0, ...extra };
  if (A.model !== model) notes.push('the scene was changed while it ran');
  if (A.model.st.iteration > 0) { try { data.unbalanced_percent = balance(m).unbalanced_percent; data.largest_movement_cm = movement(m).largest_cm; } catch { /* between two blocks */ } }
  if (p.running) data.next = 'it goes on in WeaveAid: call weaveaid_run without values to wait on, or with pause: true';
  else if (!p.converged) notes.push(`it stopped before it converged (limit ${A.scene.solver.max_iter} iterations, or the person paused it)${A.gpu && tol < 0.99e-5 ? '. The graphics card may not get this fine: "f64 polish" under Solver finishes on the processor' : ''}`);
  else if (data.unbalanced_percent > 5) notes.push(`converged, but ${data.unbalanced_percent} % of the load is not balanced yet: do not trust the numbers. ${args.accuracy === 'quick' ? 'Call weaveaid_run again without accuracy: it then calculates fine enough for numbers' : tol > 1.01e-7 ? 'Call weaveaid_run again: it goes on with a finer tolerance' : 'It cannot be calculated finer than this'}`);
  if (args.from !== 'here' && !A.protocol?.last && L.loads.length && !p.running && p.converged) notes.push('the movement counts how the weave settles by itself too. For what a load does alone: run without it, add it, then run with from: here');
  if (args.from) data.before = before; if (notes.length) data.notes = notes;
  return { data, picture: args.picture === false ? null : await shot(m), said: p.running ? `running, ${p.iteration}` : p.converged ? 'converged' : `stopped at ${p.iteration}` };
}

// ------------------------------------------------------------------ 15 results
const COLOUR = { movement: 'disp', bending: 'Mx', 'edgewise bending': 'My', torsion: 'T', 'pull and push': 'N', sliding: 'slip', 'lath families': 'family' };
async function results({ about = 'summary', colour, exaggerate, picture }, ctx) {
  const m = await front('simulate', ctx), app = m.WS.app, A = app.A, only = colour === 'lath families'; await seen(m);
  if (!(A.model.st.iteration > 0) && !only) throw new Error('Nothing is calculated yet: call weaveaid_run first.'); await until(() => !A.busy, 10, ctx, 10);
  const data = { scene: A.sceneName, ...older('simulate'), ...progress(m) }; if (A.model.st.iteration > 0) {
    const b = balance(m); data.unbalanced_percent = b.unbalanced_percent;
    if (pending(m) && !A.running) data.warning = 'something was changed since the last run: these numbers are of before. Run again.'; else if (!data.converged || b.unbalanced_percent > 5) data.warning = 'not settled yet: take the numbers as a first look only';
    if (about === 'summary' || about === 'movement') data.movement = movement(m); if (about === 'summary' || about === 'moments') data.moments = moments(m); if (about === 'summary' || about === 'knots') data.knots = knots(m);
    if (about === 'summary' || about === 'supports') data.supports = b; if (about === 'joints') data.joints = joints(m); else if (about === 'summary') { const j = joints(m); data.joints = j.hardest ? { joints: j.joints, hardest: j.hardest[0] } : j; }
  }
  if (colour) { const s = m.$('sel-colour'); s.value = COLOUR[colour]; fire(s); await sleep(120); data.colours = { of: m.$('legend-title').textContent, from: m.$('legend-lo').textContent, to: m.$('legend-hi').textContent }; if (only) delete data.colours; }
  if (exaggerate) { const e = m.$('sl-deform'); e.max = Math.max(+e.max || 0, exaggerate); e.value = exaggerate; fire(e, 'input'); data.drawn = `movement ${app.view.deform} times larger`; await sleep(120); }
  return { data, picture: picture ?? !!(colour || exaggerate) ? await shot(m) : null, said: about };
}
export const commands = { set_lath: setLath, supports_and_loads: supports, run, read_results: results };
