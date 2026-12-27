// The relaxed shape the workspaces share: where every knot of the lattice lies once Simulate's solver has let the woven
// laths settle on their supports. Simulate sets it; Assemble is told and offers to show it (Ji, 6 Dec 2026: "will it be
// possible to transfer the relaxed model from simulation to assemble 3d canvas?"; 7 Dec: "Build it as a shared shape").
// It stands beside the lattice (store.js) and the discretisation (disc-store.js) and goes one way. The lattice stays the
// design: nothing here changes it, and the shape is dropped when the shared lattice changes and Assemble shows it no more.
//
//   record = { version, source, time, lattice, n, K0, K, N, info }     null until Simulate has shared one
//   lattice  the version of the shared lattice (store.js) the source showed when it shared the shape
//   n        the number of knots; the three arrays hold 3 numbers a knot, in model units (the units of the lattice file)
//   K0       the knot in the design: the midpoint of its lattice edge. Other workspaces find their knots by it, so the
//            numbering of sites, edges and strands in the source does not matter (as with the shared joints)
//   K        the knot now: half way between the points where its two laths touch
//   N        the normal of the crossing now (the two laths' directions crossed), either way round; 0 0 0 where unknown
//   info     { scene, iteration, converged, residual, max, median, edge, cm }   max, median: the movement |K − K0| of the
//            knots; edge: the median lattice edge; all in model units. cm: centimetres a model unit, at the source's size
//
// held[ws]  the version a workspace shows, or was asked about and kept its own (undefined: it has not seen any)
//
// Kept while the page is open only: the shape belongs to a lattice and to a scene, and Simulate makes it again.
import { store } from './store.js';

const listeners = new Set();
const tell = () => { for (const fn of [...listeners]) { try { fn(shapeStore.record); } catch (e) { console.error(e); } } };

export const shapeStore = {
  record: null,
  held: {},
  /** ws shares a shape: { n, K0, K, N, info }. The others are out of date. */
  set(shape, ws) {
    const version = (shapeStore.record ? shapeStore.record.version : 0) + 1;
    shapeStore.record = { ...shape, version, source: ws || null, time: Date.now(), lattice: ws && store.held[ws] !== undefined ? store.held[ws] : store.lattice ? store.lattice.version : 0 };
    if (ws) shapeStore.held[ws] = version;
    tell(); return shapeStore.record;
  },
  /** ws shows the shared shape now */
  take(ws) { const r = shapeStore.record; if (!r) return; shapeStore.held[ws] = r.version; tell(); },
  /** ws keeps what it shows: not asked again until the shared shape changes */
  keep(ws) { const r = shapeStore.record; if (!r) return; shapeStore.held[ws] = r.version; tell(); },
  /** there is a shared shape that ws has not taken or declined */
  stale(ws) { const r = shapeStore.record; return !!r && shapeStore.held[ws] !== r.version; },
  /** no shape any more (the lattice changed) */
  drop() { if (!shapeStore.record) return; shapeStore.record = null; shapeStore.held = {}; tell(); },
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};
// the shape belongs to one lattice. It stays while Assemble still shows that one and is only offered another
store.onChange((lat) => { const r = shapeStore.record; if (r && (!lat || (lat.version !== r.lattice && store.held.assemble !== r.lattice))) shapeStore.drop(); });

/** the same shape? (every knot within tol, model units) */
export function sameShape(a, b, tol) {
  if (!a || !b || a.n !== b.n) return false;
  for (let i = 0; i < 3 * a.n; i++) if (Math.abs(a.K[i] - b.K[i]) > tol || Math.abs(a.K0[i] - b.K0[i]) > tol) return false;
  return true;
}

/** Find a workspace's knots in a shape. P: 3 numbers a knot, where the workspace's knots lie in the design (model units,
 *  the frame of the lattice file). Returns for every knot of P its index in the shape (Int32Array), or null when the two
 *  are not the same lattice: another number of knots, or a knot without its partner within tol. */
export function matchKnots(K0, P, tol) {
  const n = K0.length / 3; if (!n || P.length !== K0.length || !(tol > 0)) return null;
  const h = 8 * tol, grid = new Map(), key = (i, j, k) => `${i},${j},${k}`, c = (x) => Math.floor(x / h);
  for (let q = 0; q < n; q++) { const kk = key(c(K0[3 * q]), c(K0[3 * q + 1]), c(K0[3 * q + 2])); const l = grid.get(kk); if (l) l.push(q); else grid.set(kk, [q]); }
  const out = new Int32Array(n), used = new Uint8Array(n);
  for (let p = 0; p < n; p++) {
    const x = P[3 * p], y = P[3 * p + 1], z = P[3 * p + 2], ci = c(x), cj = c(y), ck = c(z); let best = -1, bd = tol;
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (let k = ck - 1; k <= ck + 1; k++) {
      const l = grid.get(key(i, j, k)); if (!l) continue;
      for (const q of l) { const d = Math.hypot(K0[3 * q] - x, K0[3 * q + 1] - y, K0[3 * q + 2] - z); if (d <= bd && !used[q]) { bd = d; best = q; } }
    }
    if (best < 0) return null;
    used[best] = 1; out[p] = best;
  }
  return out;
}
