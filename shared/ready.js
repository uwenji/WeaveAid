// A lattice that is ready: grown before, kept as the field of Model's solver, so that Model opens it at once and goes on from
// there as if it had grown it. One JSON file and its arrays (examples/tutorial/snowman.json, made by
// tools/make_tutorial_ready.cjs):
//
//   surface, a, steps, sites   what it was grown on, the edge length a (model units), and what came of it
//   run                        (optional) a run of Simulate on that lattice: its size, iterations and residual
//   arrays                     name: [type 'f4' | 'f8' | 'u1', first byte, length, file]
//
// It is used by the landing preset (examples/landing.json, model · grown) and by "Skip the wait" of the snowman tutorial.
const T = { f4: [Float32Array, 4], f8: [Float64Array, 8], u1: [Uint8Array, 1] }, files = new Map(), heads = new Map();
const bytes = (url) => { if (!files.has(url)) files.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); }).catch((e) => { files.delete(url); throw e; })); return files.get(url); };
/** the JSON file, or null when it cannot be read */
export function readyHead(url) {
  if (!heads.has(url)) heads.set(url, fetch(url).then((r) => (r.ok ? r.json() : null)).then((d) => (d && d.arrays ? { ...d, url } : null)).catch(() => null));
  return heads.get(url);
}
/** arrays of it by name, or null */
export async function readyArrays(head, names) {
  const out = {};
  try {
    for (const n of names) { const e = head.arrays[n]; if (!e) continue; const [K, size] = T[e[0]], b = await bytes(new URL(e[3], head.url).href); out[n] = new K(b.slice(e[1], e[1] + e[2] * size)); }
  } catch (e) { console.warn(`weave: ${head.url} could not be read`, e); return null; }
  return out;
}
/** Model (m) shows the lattice: the edge length a, then the field; 100 steps follow, which read the lattice out of it.
 *  → whether it is there */
export async function openReady(m, head, wait) {
  const s = m.WS.app.S, arr = await readyArrays(head, ['field']); if (!arr || !arr.field || !s.solver || !s.carrier || arr.field.length !== s.carrier.n) return false;
  if (Math.abs(s.a - head.a) > 1e-6) { const e = m.$('nb-a'); e.value = head.a; e.dispatchEvent(new Event('change', { bubbles: true })); }
  const meant = Math.max(s.target, 1000), c = s.carrier; s.opening = true; s.target = 0; await wait(() => !s.pumping, 8000);   // the running batch ends
  if (s.carrier !== c) { s.opening = false; s.api.run(meant); return false; }                      // another surface came in meanwhile
  s.solver.setInitial(arr.field); Object.assign(s, { lat: null, history: [], lastExtract: -1, shownStep: -1, scrubbed: false, opening: false }); s.api.run(100);
  thenAsBefore(s, meant);
  return !!(await wait(() => s.lat && s.lat.P.length / 3 === head.sites, 10000));
}
/** The growth was cut short at its present target. The next lattice (another a, another seed, another surface) grows as far as
 *  this one was meant to again, also after some more steps of this one (Run, step) */
export function thenAsBefore(s, meant) {
  if (s.asBefore) { meant = Math.max(meant, s.asBefore.meant); s.asBefore(); }
  const short = s.target; let solver = null, again = false;
  const mind = (x) => { const set = x.setInitial; solver = x; x.setInitial = function (u) { again = true; delete x.setInitial; return set.call(x, u); }; }; mind(s.solver);
  const watch = setInterval(() => {
    if (s.solver !== solver && s.solver.goesOn === solver) mind(s.solver);                           // the same growth on another solver (shared/gpu.js)
    const fresh = again || s.solver !== solver; if (!fresh && s.target >= short) return;             // (below it: the steps slider was moved back)
    const next = fresh && s.target >= short && s.target < meant; end(); if (next) s.api.run(meant);
  }, 100);
  const end = s.asBefore = Object.assign(() => { clearInterval(watch); delete solver.setInitial; s.asBefore = null; }, { meant });
}
