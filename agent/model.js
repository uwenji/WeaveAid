// Commands 5 to 7: Model. Grow, freeze, lower the winding.
import { W, front, made, shot, keepLattice, some, cm, round, until, sleep, Yes } from './run.js';

const METHOD = (S) => (S.seedMode === 'local' ? 'local centre' : S.coneMode === 'uniform' ? 'uniform field' : 'from curvature');
const S_ = (m) => m.WS.app.S;
const count = (S) => (S.lat ? S.lat.P.length / 3 : 0);
const sizes = (S) => { const c = S.carrier; return [0, 1, 2].map((i) => cm((c.hi[i] - c.lo[i]) * S.scale)); };
const growing = (S) => !S.frozen && (!!S.seedPending || !!S.healing || S.solver.steps < S.target || !!S.playing);
/** the last sixteen read-outs of the growth are alike (some 1700 steps): it stands still, though the app counts on. Six were not enough: the snowman changed again after 1300 */
const ALIKE = 16, still = (S) => { const h = S.history.slice(-ALIKE), a = h[0]; return h.length === ALIKE && a[1] > 0 && h.every((x) => x[1] === a[1] && x[2] === a[2] && x[3] === a[3]); };
made.half = (m) => { const S = S_(m); return growing(S) && !still(S); };
const neighbours = (S) => { if (!S.summary) return null; const h = Object.entries(S.summary.hist).filter(([k, n]) => +k !== 6 && n); return h.length ? Object.fromEntries(h.map(([k, n]) => [`with ${k} neighbours`, n])) : 'none'; };

export function summary(m) {
  const S = S_(m);
  return { surface: S.carrier.name, size_cm: sizes(S), sites: count(S), edge_a_cm: cm(S.a * S.scale), method: METHOD(S), singular_sites: neighbours(S), ...(S.frozen ? { frozen: true, edits: S.frozen.edits || 0 } : { growing: growing(S) && !still(S) }) };
}
export function sites(m) {
  const S = S_(m); if (!S.lat) return []; const P = S.lat.P;
  return { columns: 'site, neighbours, x_cm, y_cm, z_cm', ...some(S.summary.singular.map((i) => [i, S.lat.valence[i], ...[0, 1, 2].map((k) => cm(P[3 * i + k] * S.scale))].join(', ')), 400) };
}
export function laths(m) {
  const S = S_(m), T = S.strands, P = S.lat?.P; if (!T || !P) return []; const mid = (e) => [0, 1, 2].map((k) => (P[3 * T.edges[e][0] + k] + P[3 * T.edges[e][1] + k]) / 2);
  const rows = T.strands.map((s, i) => { let u = 0; for (let j = s.closed ? 0 : 1; j < s.knots.length; j++) { const p = mid(s.knots[j]), q = mid(s.knots.at(j - 1)); u += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); } return [i, s.closed ? 'ring' : 'open', s.knots.length, s.knots.length - new Set(s.knots).size, cm(u * S.scale)]; });
  return { columns: 'lath, ring or open, knots, times it crosses itself, length_cm', ...some(rows.map((r) => r.join(', ')), 300) };
}
/** twist and winding, by the app's own measure (Move pair) */
async function hard(S) {
  try {
    const V = await import('../workspaces/model-move.js'), L = S.lat, c = S.carrier, F = S.frozen || { ...L, P0: L.P, nrm0: Float64Array.from(L.peaks, () => 0), anchor0: L.peaks, nrm: Float64Array.from({ length: L.P.length }, (_, j) => c.N[3 * L.peaks[(j - j % 3) / 3] + j % 3]) };
    const q = new V.Search(null, V.pack(F), S.smooth); if (!q.now) return {}; const s = V.shown(q.now); return { twist_degrees: s.twist, winding_percent: s.winding };
  } catch (e) { console.warn(e); return {}; }
}
const lathCount = (S) => (S.strands ? { laths: S.strands.strands.length, of_them_rings: S.strands.strands.filter((s) => s.closed).length } : {});

/** a frozen lattice is kept before it goes; without a yes the command stops here */
function guard(m, replace) {
  const S = S_(m), F = S.frozen; if (!F) return null;
  if (!replace) throw new Yes(`The lattice in Model is frozen (${count(S)} sites${F.edits ? `, ${F.edits} edits made since` : ''}). Growing again drops it, and Model cannot open it again.`, { would_lose: summary(m) });
  return keepLattice(m);
}
const lost = (e, k) => { if (k) e.message += ` The frozen lattice is kept as ${k}: weaveaid_open kept opens it in Assemble.`; return e; };
const put = (m, id, v, type = 'change') => { const e = m.$(id); e.value = v; e.dispatchEvent(new Event(type)); };
const seeded = (S, ctx) => until(() => !S.seedPending, 60, ctx);
function resize(m, { height_cm, width_cm }) { const S = S_(m); if (height_cm) { if (!(S.carrier.hi[2] - S.carrier.lo[2] > 1e-6)) throw new Error('This surface is flat: give width_cm instead of height_cm.'); put(m, 'nb-h', height_cm); } else if (width_cm) put(m, 'nb-w', width_cm); }
async function density(m, { edge_a_cm, sites }, ctx) {
  const { S, api } = m.WS.app; await seeded(S, ctx);
  const h = S.baseCarrier?.h || S.carrier.h, want = edge_a_cm ? edge_a_cm / S.scale : Math.sqrt(S.carrier.area / (Math.sqrt(3) / 2 * sites)), most = [3, 2, 1, 0].find((l) => (S.baseCarrier?.n || 0) * 4 ** l <= 1.2e6) ?? 0, level = Math.min(most, Math.max(0, Math.ceil(Math.log2(6 * h / want) - 1e-9)));   // no finer than the app lets the person go
  if (level !== S.refine) await api.setRefine(level); await seeded(S, ctx); api.onDensityChange(want); return Math.abs(S.a - want) < 1e-6 * want ? null : `the surface allows an edge a between ${cm(6 * S.carrier.h * S.scale)} and ${cm(14 * S.carrier.h * S.scale)} cm here, so ${cm(S.a * S.scale)} cm was taken`;
}
let held = null;                                                       // the limit of steps before the last stop
/** the growth stops where it stands. The limit of steps comes back with the next growth, whoever starts it */
function hold(m) {
  const { S, api, syncRun } = m.WS.app, was = held && S.target === held.at ? held.was : S.target, s = S.solver, at = s.steps; if (held) clearInterval(held.t); held = null; S.playing = false; api.run(at); syncRun(); if (!(was > at)) return;
  const t = setInterval(() => { if (S.target !== at) { clearInterval(t); held = null; } else if (S.solver && !S.seedPending && (S.solver !== s || S.solver.steps < at)) { clearInterval(t); held = null; api.run(was); } }, 300); held = { t, was, at };
}
async function settle(m, seconds, ctx) {
  const { S } = m.WS.app, t0 = performance.now(); let told = 0;
  const done = () => { if (performance.now() - told > 5000) { told = performance.now(); ctx.far?.(`${count(S)} sites, step ${S.solver.steps}`); } return !S.seedPending && !S.healing && !S.freezing && (S.frozen || still(S) || (S.solver.steps >= S.target && !S.playing)); };
  const ok = await until(done, seconds, ctx, 150); if (ok && !S.frozen && S.solver.steps < S.target) { hold(m); await sleep(60); }                   // it stays as it is told: no more steps
  return { ok: !!ok, seconds: Math.round((performance.now() - t0) / 1000) };
}
async function grown(m, t, picture) {
  const S = S_(m); return { data: { ...summary(m), ...(t.ok ? { state: S.frozen ? 'frozen' : !count(S) ? 'only seeded, no lattice yet: call weaveaid_grow without values to let it grow' : t.stopped ? 'stopped' : 'grown, stands still' } : { state: `still growing after ${t.seconds} s: call weaveaid_grow without values to wait on, or freeze it as it is` }), ...(t.ok ? lathCount(S) : {}) }, picture: picture === false ? null : await shot(m) };
}

async function grow(args, ctx) {
  const w = W(), M0 = !!w.M.model, m = await front('model', ctx), { S, api } = m.WS.app, notes = [];
  const surface = args.surface, method = args.method, dense = args.edge_a_cm != null || args.sites != null, sized = args.height_cm != null || args.width_cm != null;
  if (args.edge_a_cm != null && args.sites != null) throw new Error('Give edge_a_cm or sites, not both.');
  if (args.height_cm != null && args.width_cm != null) throw new Error('Give height_cm or width_cm, not both: the other sizes follow.');
  if (args.valence != null && method !== 'local centre' && !(method == null && S.seedMode === 'local')) throw new Error('valence belongs to the method local centre.');
  if (args.stop) { await seeded(S, ctx); hold(m); await sleep(200); return { ...(await grown(m, { ok: true, stopped: true }, args.picture)), said: 'stopped' }; }
  if (!M0) await until(() => S.lat, 20, ctx);
  const before = { ...summary(m) }, again = surface != null || method != null || dense || args.valence != null;
  let name = null;
  if (surface != null) {
    name = S.manifest.find((x) => x.name.toLowerCase() === surface.trim().toLowerCase())?.name || (/snow\s*m[ae]n/i.test(surface) ? S.manifest.find((x) => x.name === 'snowmen')?.name : null);
    if (!name) throw new Error(`There is no surface ${surface}. There are: ${S.manifest.map((x) => x.name).join(', ')}. For a mesh file use weaveaid_open with as: surface.`);
    if (!sized) throw new Error('Say how large it is: give height_cm (or width_cm for a flat one). Ask the person if you do not know.');
  }
  const k = again ? guard(m, args.replace) : null; if (k) notes.push(`the frozen lattice is kept as ${k}`);
  try {
    if (again && S.frozen && !name) m.WS.app.unfreeze();                                             // a new surface drops it by itself, once it is in
    if (S.healing) { ctx.far?.('waiting for the healing to end'); await until(() => !S.healing, 60, ctx); }
    if (name) { await seeded(S, ctx); await m.WS.app.loadCarrierByName(name); if (S.carrier.name.toLowerCase() !== name.toLowerCase()) throw new Error(`The surface ${name} could not be opened: ${S.msg}`); }
    if (sized) resize(m, args);
    if (method != null || args.valence != null) {
      await seeded(S, ctx);
      if (method === 'local centre' || (method == null && args.valence != null)) {
        if (S.seedMode !== 'local') api.setSeedMode('local');
        if (args.valence) { put(m, 'sl-valence', args.valence, 'input'); m.$('sl-valence').dispatchEvent(new Event('change')); m.WS.app.setCentre(S.centre, 'picked'); }
      } else { ctx.far?.('placing the singular sites'); api.setConeMode(method === 'uniform field' ? 'uniform' : 'greedy'); if (S.seedMode !== 'global') api.setSeedMode('global'); }
    }
    if (dense) { const why = await density(m, args, ctx); if (why) notes.push(why); }
  } catch (e) { throw S.frozen ? e : lost(e, k); }
  if (again) { await seeded(S, ctx); api.run(10000); made.at = Date.now(); await sleep(300); }
  else if (!S.frozen && !still(S) && S.solver.steps >= S.target) api.run(10000);
  if (sized && !again) made.at = Date.now();
  const t = await settle(m, args.wait_s ?? 80, ctx), r = await grown(m, t, args.picture);
  if (again || sized) r.data.before = before; if (notes.length) r.data.notes = notes;
  r.said = again || sized ? `${S.carrier.name}${count(S) ? `, ${count(S)} sites` : ''}` : 'waited'; return r;
}

async function freeze({ on = true, smoothing, replace, picture }, ctx) {
  const m = await front('model', ctx), { S, api, freezeNow, unfreeze } = m.WS.app;
  if (!on) {
    if (!S.frozen) return { data: { ...summary(m), note: 'the lattice is not frozen' } };
    const edits = S.frozen.edits || 0; if (edits && !replace) throw new Yes(`${edits} edits were made since the freeze. Going back to the growing lattice drops them.`, { would_lose: summary(m) });
    const k = edits ? keepLattice(m) : null;
    unfreeze(); api.run(10000); made.at = Date.now(); await sleep(300);
    return { data: { ...summary(m), state: 'growing again', ...(k ? { notes: [`the edited lattice is kept as ${k}`] } : {}) }, picture: picture === false ? null : await shot(m), said: 'growing again' };
  }
  const was = !!S.frozen, sweeps = S.smooth.sweeps, early = !was && !still(S) && growing(S);
  await until(() => !S.seedPending && !S.healing, 60, ctx); if (!was) await freezeNow(); if (!S.frozen) throw new Error(S.msg || 'There is nothing to freeze yet: grow a lattice first.');
  if (smoothing != null) { api.setSmooth({ sweeps: smoothing }); await sleep(200); }
  if (!was || S.smooth.sweeps !== sweeps) made.at = Date.now();                                      // called again only to read it: nothing new
  return { data: { ...summary(m), ...lathCount(S), ...(await hard(S)), ...(S.frozen.now?.shape?.folded ? { folded_triangles: S.frozen.now.shape.folded } : {}), ...(was && smoothing == null ? { note: 'it was frozen already' } : {}), ...(early ? { note: 'it was still growing: this is the lattice of that moment' } : {}) }, picture: picture === false ? null : await shot(m), said: `${count(S)} sites` };
}

// ------------------------------------------------------------------ the winding
let moves = null;                                                      // the last list: { frozen, key (the smoothing), tris, base, list }
async function lower({ do: what, move, picture }, ctx) {
  const m = await front('model', ctx), { S, api } = m.WS.app, F = S.frozen; if (!F) throw new Error('The lattice is not frozen: call weaveaid_freeze first.');
  const V = await import('../workspaces/model-move.js');
  if (what === 'suggest') {
    const { sweeps, mu, holdRim, holdSing } = S.smooth, key = [sweeps, mu, holdRim, holdSing].join('|'), base = moves?.frozen === F && moves.key === key ? moves.base : null;
    const worker = new Worker(new URL('../workspaces/model-move-worker.js', import.meta.url), { type: 'module' });
    let R; try {
      R = await new Promise((ok, no) => { worker.onmessage = ({ data }) => (data.error ? no(new Error(data.error)) : data.done && ok(data)); worker.onerror = () => no(new Error('the search stopped')); worker.postMessage({ carrier: V.packCarrier(S.carrier) }); worker.postMessage({ start: 1, D: V.pack(F), o: { sweeps, mu, holdRim, holdSing }, base }); until(() => ctx.gone(), 170).then(() => no(new Error('the search took too long'))); });
    } finally { worker.terminate(); }
    if (!R.now) throw new Error(R.why === 'thin' ? 'The lattice runs into itself in a thin part, so no move can be suggested. A smaller edge a may help.' : `No move can be suggested for this lattice${R.why ? ` (${R.why})` : ''}.`);
    moves = { frozen: F, key, tris: F.tris, base: base || R.now, list: R.list }; const now = V.shown(R.now);
    return { data: { now: { twist_degrees: now.twist, winding_percent: now.winding, singular_sites: R.now.sing }, moves: R.list.map((x, i) => { const s = V.shown(x); return { move: i + 1, what: x.one ? 'one site steps on, leaving a new 5 and 7' : 'two sites step on together', twist_degrees: s.twist, winding_percent: s.winding, singular_sites: R.now.sing + x.sing }; }), ...(R.list.length ? {} : { note: 'no move makes this lattice better' }) }, said: `${R.list.length} moves` };
  }
  const was = await hard(S);
  if (what === 'undo') { if (!S.undo.length) throw new Error('There is no edit to undo.'); api.undoEdit(); }
  else {
    if (!move) throw new Error('Give the number of the move, from the last list of suggestions.');
    const x = moves?.list[move - 1]; if (!x || moves.frozen !== F || moves.tris !== F.tris) throw new Error('The lattice changed since the last suggestions, or there is no such move: call this with do: suggest again.');
    if (!api.edit((c, G) => { V.takeOver(G, x.take); return { ok: true, msg: `moved ${x.from.join(' and ')}` }; })) throw new Error(S.msg || 'The move could not be made.');
  }
  await sleep(150); made.at = Date.now();
  return { data: { ...summary(m), ...lathCount(S), ...(await hard(S)), before: was, can_undo: S.undo.length }, picture: picture === false ? null : await shot(m), said: what === 'undo' ? 'undone' : `move ${move}` };
}

/** a mesh of the person becomes the surface to grow on (weaveaid_open, as: surface) */
export async function surfaceFile({ name, data, up = '+z', height_cm, replace }, ctx) {
  const m = await front('model', ctx), { S, openFile, api } = m.WS.app, before = summary(m), k = guard(m, replace), was = S.carrier;
  await seeded(S, ctx); const sel = m.$('sel-imp-up'), had = sel.value; sel.value = up;               // without its event: that would turn the mesh that is open
  await openFile(new File([data], name));
  await until(() => S.carrier !== was || m.$('import-prog').hidden, 120, ctx, 100); if (S.carrier === was) { sel.value = had; throw new Error(`${name} could not become a surface: ${String(S.msg).slice(0, 200)}`); }
  try { if (height_cm) resize(m, { height_cm }); } catch (e) { throw lost(e, k); } api.run(10000); made.at = Date.now();
  const t = await settle(m, 45, ctx), r = await grown(m, t); r.data.before = before; if (k) r.data.notes = [`the frozen lattice is kept as ${k}`];
  if (!height_cm) r.data.note = 'no height was given: say the size back to the person, and set it with weaveaid_grow height_cm if it is wrong'; return r;
}
export const commands = { grow, freeze, lower_winding: lower };
