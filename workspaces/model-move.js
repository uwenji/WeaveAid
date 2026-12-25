// Model · Edit · Move pair: two singular sites step one edge on, together (Ji, 24 Dec: "looks great, please add it").
//
// A lath runs along a row of triangles, and the lattice edges inside that row all lean one way. Flip every one of them
// from one singular site to another: each site in between loses an edge and gains one, so it stays as it was, and at
// each end the 5 or the 7 steps on to the site beside it. The laths are joined up in another way after it, and that is
// what changes how often a lath crosses itself (the winding).
// One singular site can go alone as well (Ji, 25 Dec: "please add it"). Its row ends between two regular sites, and those
// become a new 5 and a new 7: two more singular sites, every time. Only where the row runs out at the rim it costs nothing.
//
// This file has no page in it: the worker (model-move-worker.js), the panel (model-move-panel.js) and the test
// (tools/test_move_pair.mjs) all use it.
//   mesh, moves, shifted     the lattice as half-edges, every possible move with its winding, the triangles after one
//   singles                  the same for one singular site alone
//   evaluate                 one move carried out as the app does it, smoothing included, and its numbers
//   Search                   the suggestions and the moves by hand, in small steps so that a worker can be interrupted
import { derive, neighbours, edgeKey } from '../model/js/latedit.js';
import { relax, reset, movable } from '../model/js/smooth.js';

const DEG = 180 / Math.PI;
const prev = (h) => (h % 3 ? h - 1 : h + 2), next = (h) => (h % 3 === 2 ? h - 2 : h + 1);
const MOST = 24;                                                     // the longest row, in flips
const NEAR = 3, LOCAL = 40;                                          // rings round the row that settle first, and their sweeps
/** what a suggestion may cost in even edges, against the lattice as it was when it was frozen: spread (%), length (of the mean) */
export const LIMITS = { cv: 1, len: 0.03, max: 1.25, min: 0.78 };
/** the two numbers as the card shows them: twist to a tenth of a degree, winding to a percent. "Not worse" and "better" are
 *  read off these, so that a suggestion never shows a number going up. */
export const shown = (r) => ({ twist: Math.round(10 * r.twist) / 10, winding: Math.round(r.winding) });
/** by hand more is allowed: only a row that folds over or tears the lattice is left out */
export const HAND = { min: 0.55, max: 1.6 };

// ------------------------------------------------------------------ the lattice as half-edges
/** the triangles all the same way round. On a thin part (the ears of the bunny) the lattice can come with one the wrong way;
 *  Assemble puts that right when it takes a lattice over (weave.js · orientConsistent), so the weave is the one of these. */
function oriented(T) {
  const n = T.length / 3, by = new Map(), way = new Int8Array(n);
  for (let h = 0; h < T.length; h++) { const k = edgeKey(T[h], T[next(h)]); if (!by.has(k)) by.set(k, []); by.get(k).push(h); }
  for (const l of by.values()) if (l.length > 2) return { why: 'thin' };
  for (let t0 = 0; t0 < n; t0++) {
    if (way[t0]) continue; way[t0] = 1; const part = [t0]; let sum = 0;
    for (const t of part) { sum += way[t]; for (let h = 3 * t; h < 3 * t + 3; h++) for (const g of by.get(edgeKey(T[h], T[next(h)]))) { const u = (g - g % 3) / 3; if (u === t) continue; const w = T[g] === T[h] ? -way[t] : way[t]; if (!way[u]) { way[u] = w; part.push(u); } else if (way[u] !== w) return { why: 'one-sided' }; } }
    if (sum < 0) for (const t of part) way[t] = -way[t];              // the few give way to the many
  }
  const R = Int32Array.from(T); let turned = 0; for (let t = 0; t < n; t++) if (way[t] < 0) { R[3 * t + 1] = T[3 * t + 2]; R[3 * t + 2] = T[3 * t + 1]; turned++; }
  return { T: turned ? R : T };
}
/** corner h = 3 t + k stands for the edge from its site to the next one in triangle t; adj: the same edge seen from the
 *  other triangle, −1 at the rim. null when the triangles do not all run the same way round (a one-sided surface). */
export function mesh(T, n) {
  const N = T.length, adj = new Int32Array(N).fill(-1), at = new Map(), val = new Int32Array(n), rim = new Uint8Array(n);
  for (let h = 0; h < N; h++) { const key = T[h] * 2097152 + T[next(h)]; if (at.has(key)) return null; at.set(key, h); val[T[h]]++; }
  let edges = 0;
  for (let h = 0; h < N; h++) {
    const g = at.get(T[next(h)] * 2097152 + T[h]);
    if (g === undefined) { rim[T[h]] = 1; rim[T[next(h)]] = 1; edges++; } else { adj[h] = g; if (h < g) edges++; }
  }
  return { T, adj, n, val, rim, edges, has: (i, j) => at.has(i * 2097152 + j) || at.has(j * 2097152 + i) };
}
/** which lath wraps each corner (id), and with `list` the corners of every lath in order. A lath enters a triangle through
 *  one edge and leaves through the next one, round the corner between them; at the rim it ends. */
function trace(T, adj, id, list = null) {
  const N = T.length; id.fill(-1); let laths = 0;
  for (let h0 = 0; h0 < N; h0++) {
    if (id[h0] >= 0) continue;
    const w = list ? [] : null; let h = h0, d = 0, open = false;
    for (;;) {
      id[h] = laths; if (w) w.push(h);
      if (d === 0) { h = adj[h]; if (h < 0) { open = true; break; } d = 1; }
      else { const g = adj[prev(h)]; if (g < 0) { open = true; break; } h = next(g); d = 0; }
      if (h === h0 && d === 0) break;
      if (id[h] >= 0) return -1;
    }
    if (open) {                                                       // the other half of a lath that ends at the rim
      const back = []; h = h0; d = 0;
      for (;;) {
        if (d === 0) { const g = adj[prev(h)]; if (g < 0) break; h = next(g); d = 1; } else { h = adj[h]; if (h < 0) break; d = 0; }
        if (id[h] >= 0) return -1; id[h] = laths; if (w) back.push(h);
      }
      if (w) w.unshift(...back.reverse());
    }
    if (list) list.push({ w, open }); laths++;
  }
  return laths;
}
/** the knots where a lath crosses itself, in percent */
function selfPct(adj, id, edges) { let self = 0; for (let e = 0; e < adj.length; e++) if ((adj[e] < 0 || e < adj[e]) && id[e] === id[next(e)]) self++; return 100 * self / edges; }
/** laths and winding of a lattice */
export function winding(M) { const id = new Int32Array(M.T.length), laths = trace(M.T, M.adj, id); return laths < 0 ? null : { laths, winding: selfPct(M.adj, id, M.edges) }; }

// ------------------------------------------------------------------ the moves
/** every move that does not make the lattice more singular: {lath, i, m, from, to, winding}. `from` are the two sites the
 *  singularities leave, `to` the two they step on to (a 7 that steps on to a 5 cancels with it); m the edges that flip.
 *  far: a 5 and a 7 side by side go over to the other end of the row, together. */
export function moves(M) {
  const list = [], id = new Int32Array(M.T.length); if (trace(M.T, M.adj, id, list) < 0) return [];
  const { T, val, rim } = M, off = (v, d) => Math.abs(v + d - 6) - Math.abs(v - 6), one = (v, d) => (v + d !== 6) - (v !== 6), out = [], seen = new Set(), B = buffers(M);
  list.forEach((s, lath) => {
    const n = s.w.length, W = s.open ? (i) => (i < 0 || i >= n ? -1 : T[s.w[i]]) : (i) => T[s.w[((i % n) + n) % n]];
    for (let i = 0; i < n; i++) {
      const a = W(i - 2), b = W(i - 1); if (a < 0 || b < 0 || rim[a] || rim[b]) continue;
      const c0 = off(val[a], 1) + off(val[b], -1); if (c0 > 2) continue;
      for (let m = 1; m <= MOST && 2 * m < n; m++) {
        const l = i + 2 * (m - 1), p = W(l), q = W(l + 1); if (p < 0 || q < 0) break; if (rim[p] || rim[q]) continue;
        if (c0 + off(val[p], -1) + off(val[q], 1) > 4) continue;
        const D = new Map([[a, 1]]); D.set(b, (D.get(b) || 0) - 1); D.set(p, (D.get(p) || 0) - 1); D.set(q, (D.get(q) || 0) + 1);
        let dE = 0, dn = 0, low = false; for (const [x, d] of D) { dE += off(val[x], d); dn += one(val[x], d); if (val[x] + d < 3) low = true; }
        if (low || dE > 0 || dn > 0) continue;
        const mv = { lath, i, m, sing: dn };
        if (!shift(M, s, mv, B)) continue;
        if (m === 1) { const k = edgeKey(B.flips[0], B.flips[1]); if (seen.has(k)) continue; seen.add(k); }   // one edge lies in two rows
        const laths = trace(B.T, B.adj, B.id); if (laths < 0) continue;
        const nv = (x) => val[x] + (D.get(x) || 0), gain = (x) => Math.abs(val[x] - 6) - Math.abs(nv(x) - 6), way = (x, y) => (gain(x) >= gain(y) ? [x, y] : [y, x]);
        const [f0, t0] = way(b, a), [f1, t1] = way(p, q);
        mv.from = [f0, f1]; mv.to = [t0, t1];
        if (val[a] === 6 && val[b] === 6) { mv.from = [p, q]; mv.to = [a, b]; mv.far = true; }              // nothing leaves here: the 5 and the 7 of the other end come over, along the whole row
        else if (val[p] === 6 && val[q] === 6) { mv.from = [b, a]; mv.to = [q, p]; mv.far = true; }
        mv.winding = selfPct(B.adj, B.id, M.edges); mv.laths = laths; mv.tris = B.row.slice(0, 2 * m); mv.key = `${lath}.${i}.${m}`;
        out.push(mv);
      }
    }
  });
  M.list = list; return out;
}
/** every move of one 5 or one 7 alone, on to a regular site beside it: like those of moves(), `from` and `to` with one site
 *  each. sing: 2, and `born` the two sites at the end of the row that turn into a 5 and a 7, as [site, valence]; or 0 and
 *  none of them, where the row runs out at the rim. After moves(M), which leaves the laths in M.list. */
export function singles(M) {
  const { T, val, rim } = M, out = [], seen = new Set(), B = buffers(M), six = (x) => val[x] === 6 && !rim[x];
  /** up gains an edge, down loses one: [the singular site, where it goes] when that is a step */
  const step = (up, down) => (rim[up] || rim[down] ? null : val[up] === 5 && val[down] === 6 ? [up, down] : val[down] === 7 && val[up] === 6 ? [down, up] : null);
  const third = (h, x) => { const t = h - h % 3; for (let j = t; j < t + 3; j++) if (T[j] !== T[h] && T[j] !== x) return T[j]; return -1; };
  (M.list || []).forEach((s, lath) => {
    const w = s.w, n = w.length; if (n < 2) return;
    const X0 = s.open ? third(w[0], T[w[1]]) : -1, X1 = s.open ? third(w[n - 1], T[w[n - 2]]) : -1;            // at the rim the row has one more site at each end: the third corner of its first and of its last triangle
    const W = s.open ? (i) => (i === -1 ? X0 : i === n ? X1 : i < 0 || i > n ? -1 : T[w[i]]) : (i) => T[w[((i % n) + n) % n]];
    for (let i = s.open ? 1 : 0; i < n; i++) {
      const a = W(i - 2), b = W(i - 1); if (a < 0 || b < 0) continue;
      const near = step(a, b), end = (six(a) && six(b)) || (rim[a] && rim[b]); if (!near && !end) continue;
      for (let m = 1; m <= MOST && (s.open || 2 * m < n); m++) {
        const l = i + 2 * (m - 1), p = W(l), q = W(l + 1); if (p < 0 || q < 0 || (s.open && l >= n)) break;
        const st = near ? ((six(p) && six(q)) || (rim[p] && rim[q]) ? near : null) : step(q, p); if (!st) continue;
        if (new Set([a, b, p, q]).size < 4) continue;
        const [up, down] = near ? [q, p] : [a, b], open = !!rim[up]; if (open && val[down] < 3) continue;
        const mv = { lath, i, m, one: true, sing: open ? 0 : 2, from: [st[0]], to: [st[1]], born: open ? [] : [[down, 5], [up, 7]] };
        if (!shift(M, s, mv, B)) continue;
        if (m === 1) { const k = edgeKey(B.flips[0], B.flips[1]); if (seen.has(k)) continue; seen.add(k); }   // one edge lies in two rows
        const laths = trace(B.T, B.adj, B.id); if (laths < 0) continue;
        mv.winding = selfPct(B.adj, B.id, M.edges); mv.laths = laths; mv.tris = B.row.slice(0, 2 * m); mv.key = `${lath}.${i}.${m}`; out.push(mv);
      }
    }
  });
  return out;
}
const buffers = (M) => ({ T: new Int32Array(M.T.length), adj: new Int32Array(M.T.length), id: new Int32Array(M.T.length), flips: [], made: [], row: [] });
/** the triangles after a move, into the buffers B: T, adj, flips (the edges that go, two sites each), made (those that
 *  come), row (the triangles). false when the row runs over itself or an edge would be there twice. */
function shift(M, s, mv, B) {
  const { T, adj } = M, n = s.w.length, used = new Set(), at = (i) => s.w[((i % n) + n) % n], flips = B.flips = [], made = B.made = [], row = B.row = [], quads = [];
  for (let k = 0; k < mv.m; k++) {
    const h1 = at(mv.i + 2 * k - 1), h2 = at(mv.i + 2 * k), t1 = (h1 - h1 % 3) / 3, t2 = (h2 - h2 % 3) / 3; if (t1 === t2 || used.has(t1) || used.has(t2)) return false; used.add(t1); used.add(t2);
    const u = T[h1], v = T[h2]; let e = -1; for (let j = 3 * t1; j < 3 * t1 + 3; j++) if ((T[j] === u && T[next(j)] === v) || (T[j] === v && T[next(j)] === u)) e = j;
    if (e < 0) return false; const g = adj[e]; if (g < 0 || (g - g % 3) / 3 !== t2) return false;
    const P = T[prev(e)], Q = T[prev(g)]; if (P === Q) return false;
    quads.push(e, g); flips.push(T[e], T[next(e)]); made.push(P, Q); row.push(t1, t2);
  }
  for (let k = 0; k < made.length; k += 2) {
    const p = made[k], q = made[k + 1]; for (let j = 0; j < k; j += 2) if ((made[j] === p && made[j + 1] === q) || (made[j] === q && made[j + 1] === p)) return false;
    if (M.has(p, q)) { let gone = false; for (let j = 0; j < flips.length; j += 2) if ((flips[j] === p && flips[j + 1] === q) || (flips[j] === q && flips[j + 1] === p)) gone = true; if (!gone) return false; }
  }
  B.T.set(T); B.adj.set(adj); const to = new Map();
  for (let k = 0; k < quads.length; k += 2) {                          // e = A → B with P behind it, g = B → A with Q: they become A Q P and Q B P
    const e = quads[k], g = quads[k + 1], x = e - e % 3, y = g - g % 3, A = T[e], C = T[next(e)], P = T[prev(e)], Q = T[prev(g)];
    B.T[x] = A; B.T[x + 1] = Q; B.T[x + 2] = P; B.T[y] = Q; B.T[y + 1] = C; B.T[y + 2] = P;
    to.set(next(g), x); to.set(prev(e), x + 2); to.set(prev(g), y); to.set(next(e), y + 1); B.adj[x + 1] = y + 2; B.adj[y + 2] = x + 1;
  }
  for (const [old, now] of to) { const o = adj[old], p = o < 0 ? -1 : to.get(o) ?? o; B.adj[now] = p; if (p >= 0) B.adj[p] = now; }
  return true;
}
/** the triangles after move mv of the list made by moves(M), and the edges it makes */
export function shifted(M, mv) { const B = buffers(M); return shift(M, M.list[mv.lath], mv, B) ? { T: B.T, made: B.made } : null; }

// ------------------------------------------------------------------ the numbers
/** normal of every site: the triangles round it by their area, as the weave has it (assemble/js/weave.js) */
function siteNormals(P, T, N) {
  N.fill(0);
  for (let t = 0; t < T.length; t += 3) { const a = 3 * T[t], b = 3 * T[t + 1], c = 3 * T[t + 2], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const i of [a, b, c]) { N[i] += x; N[i + 1] += y; N[i + 2] += z; } }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
  return N;
}
/** the turn of the surface normal along the piece of lath round corner h, from the knot before it to the knot after it, in
 *  degrees: a knot is the middle of its edge, its normal the mean of the two sites' */
function turn(P, N, T, h) {
  const a = 3 * T[h], b = 3 * T[next(h)], c = 3 * T[prev(h)];
  let tx = P[b] - P[c], ty = P[b + 1] - P[c + 1], tz = P[b + 2] - P[c + 2]; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;       // from knot (c a) to knot (a b): half of b − c
  let x0 = N[c] + N[a], y0 = N[c + 1] + N[a + 1], z0 = N[c + 2] + N[a + 2], x1 = N[a] + N[b], y1 = N[a + 1] + N[b + 1], z1 = N[a + 2] + N[b + 2];
  const l0 = Math.hypot(x0, y0, z0) || 1, l1 = Math.hypot(x1, y1, z1) || 1; x0 /= l0; y0 /= l0; z0 /= l0; x1 /= l1; y1 /= l1; z1 /= l1;
  const d0 = x0 * tx + y0 * ty + z0 * tz, d1 = x1 * tx + y1 * ty + z1 * tz; x0 -= d0 * tx; y0 -= d0 * ty; z0 -= d0 * tz; x1 -= d1 * tx; y1 -= d1 * ty; z1 -= d1 * tz;
  return Math.abs(Math.atan2((y0 * z1 - z0 * y1) * tx + (z0 * x1 - x0 * z1) * ty + (x0 * y1 - y0 * x1) * tz, x0 * x1 + y0 * y1 + z0 * z1)) * DEG;
}
const p95 = (v) => { const s = Float64Array.from(v).sort(); return s.length ? s[Math.min(s.length - 1, Math.floor(0.95 * s.length))] : 0; };
/** twist: only 1 in 20 of the lath pieces between two knots turns more (°) · the spread and the ends of the edge lengths
 *  (of the mean) · the triangles that face away from the surface */
export function measure(P, nrm, T) {
  const N = siteNormals(P, T, new Float64Array(P.length)), tw = new Float64Array(T.length); for (let h = 0; h < T.length; h++) tw[h] = turn(P, N, T, h);
  let s1 = 0, s2 = 0, ne = 0, min = Infinity, max = 0; const seen = new Set();
  for (let h = 0; h < T.length; h++) { const i = T[h], j = T[next(h)], k = edgeKey(i, j); if (seen.has(k)) continue; seen.add(k); const l = Math.hypot(P[3 * i] - P[3 * j], P[3 * i + 1] - P[3 * j + 1], P[3 * i + 2] - P[3 * j + 2]); s1 += l; s2 += l * l; ne++; if (l < min) min = l; if (l > max) max = l; }
  const mean = s1 / ne; let folded = 0; for (let t = 0; t < T.length; t += 3) if (away(P, nrm, T, t)) folded++;
  return { twist: p95(tw), cv: 100 * Math.sqrt(Math.max(0, s2 / ne - mean * mean)) / mean, min: min / mean, max: max / mean, mean, folded, tw, N };
}
function away(P, nrm, T, t) {
  const a = 3 * T[t], b = 3 * T[t + 1], c = 3 * T[t + 2], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
  return (uy * vz - uz * vy) * (nrm[a] + nrm[b] + nrm[c]) + (uz * vx - ux * vz) * (nrm[a + 1] + nrm[b + 1] + nrm[c + 1]) + (ux * vy - uy * vx) * (nrm[a + 2] + nrm[b + 2] + nrm[c + 2]) < 0;
}

// ------------------------------------------------------------------ one move carried out
/** a frozen lattice of its own from what the edits keep of one (peaks, tris, P0, nrm0, anchor0, restFix, ext) */
const lattice = (D) => derive({ peaks: D.peaks, tris: D.tris, P0: D.P0, nrm0: D.nrm0, anchor0: D.anchor0, P: Float64Array.from(D.P0), nrm: Float64Array.from(D.nrm0), anchor: Int32Array.from(D.anchor0), restFix: new Map(D.restFix || []), ext: D.ext || null, sweeps: 0, edits: (D.edits || 0) + 1 });
const smoothed = (c, F, o) => relax(c, F, { sweeps: o.sweeps, mu: o.mu, move: movable(F, { holdRim: o.holdRim, holdSingular: o.holdSing }) });
/** a move on the lattice D with the smoothing o, exactly as it will be in the app: the row flips, the sites round it settle
 *  and start from there, then the smoothing as it is set. Returns the lattice to take over (take) and its numbers. */
export function evaluate(c, M, D, o, mv) {
  const S = shifted(M, mv); if (!S) return null;
  let L = 0; const old = D.tris, P0 = D.P0, fix = new Map(D.restFix || []);
  for (let h = 0; h < old.length; h++) { const i = old[h], j = old[next(h)]; L += fix.get(edgeKey(i, j)) ?? Math.hypot(P0[3 * i] - P0[3 * j], P0[3 * i + 1] - P0[3 * j + 1], P0[3 * i + 2] - P0[3 * j + 2]); } L /= old.length;
  const near = new Set(S.made); for (let k = 0; k < S.made.length; k += 2) fix.set(edgeKey(S.made[k], S.made[k + 1]), L);
  const F = lattice({ ...D, tris: S.T, restFix: fix }), nb = neighbours(F); for (let r = 0; r < NEAR; r++) for (const i of [...near]) for (const j of nb[i]) near.add(j);
  const move = new Uint8Array(F.peaks.length); for (const i of near) if (!o.holdRim || F.interior[i]) move[i] = 1;
  relax(c, F, { sweeps: LOCAL, move });
  F.P0 = Float64Array.from(F.P); F.nrm0 = Float64Array.from(F.nrm); F.anchor0 = Int32Array.from(F.anchor); F._tb = null; F.sweeps = 0;
  const take = { tris: S.T, P0: F.P0, nrm0: F.nrm0, anchor0: F.anchor0, restFix: fix };
  smoothed(c, F, o); const { twist, cv, min, max, folded } = measure(F.P, F.nrm, F.tris);
  return { take, twist, cv, min, max, folded, winding: mv.winding };
}
/** the lattice of an evaluated move put on the frozen lattice F of the app (inside an edit, so that Undo takes it back) */
export function takeOver(F, take) { Object.assign(F, { tris: take.tris, P0: take.P0, nrm0: take.nrm0, anchor0: take.anchor0, restFix: new Map(take.restFix) }); F.edits = (F.edits || 0) + 1; derive(F); reset(F); }

// ------------------------------------------------------------------ the search
/** what the search needs of the frozen lattice, to send to the worker */
export const pack = (F) => ({ peaks: F.peaks, tris: F.tris, P0: F.P0, nrm0: F.nrm0, anchor0: F.anchor0, restFix: F.restFix || null, ext: F.ext || null, edits: F.edits || 0, P: F.P, nrm: F.nrm });
/** what projecting on to the surface needs of the carrier (smooth.js · project) */
export const packCarrier = (c) => ({ n: c.n, V: c.V, N: c.N, F: c.F, graph: { indptr: c.graph.indptr, indices: c.graph.indices } });

/** The search on one lattice with one smoothing. step() does a few milliseconds of work and says whether there is more;
 *  `suggested` is the list so far. hand(site) and row(a, b) answer a click at once. */
export class Search {
  constructor(c, D, o, base = null) {
    const O = oriented(D.tris); if (O.T && O.T !== D.tris) D = { ...D, tris: O.T };
    this.c = c; this.D = D; this.o = o; this.M = O.T ? mesh(D.tris, D.peaks.length) : null; this.why = O.why || ''; this.suggested = []; this.done = false; this.exact = new Map(); this.rough = new Map();
    if (!this.M) { this.now = null; this.all = []; this.done = true; return; }
    const m = measure(D.P, D.nrm, D.tris), w = winding(this.M); let sing = 0; for (let i = 0; i < this.M.n; i++) if (!this.M.rim[i] && this.M.val[i] !== 6) sing++;
    this.m = m; this.now = { twist: m.twist, winding: w ? w.winding : 0, cv: m.cv, min: m.min, max: m.max, folded: m.folded, sing }; this.base = base || this.now;
    this.nb = null; this.phase = w ? 0 : 9; this.all = []; if (!w) this.done = true;
  }
  /** a quick look at a move: the sites round the row evened out by their edges alone from where they are now, the twist
   *  only where something changed. Good to about a tenth of a degree or two; what is shown is always evaluated in full. */
  look(mv) {
    const hit = this.rough.get(mv.key); if (hit) return hit;
    const { M, D, m } = this, S = shifted(M, mv), T = S.T, P = this.PP || (this.PP = new Float64Array(D.P.length)), N = this.NN || (this.NN = new Float64Array(D.P.length)), nrm = D.nrm; P.set(D.P); N.set(m.N);
    const nb = this.nb || (this.nb = lists(D.tris, M.n)), gone = new Set(); for (const t of mv.tris) for (let k = 0; k < 3; k++) gone.add(edgeKey(D.tris[3 * t + k], D.tris[3 * t + (k + 1) % 3]));
    const own = new Map(), add = (i, j) => { let l = own.get(i); if (!l) { l = nb[i].slice(); own.set(i, l); } if (!l.includes(j)) l.push(j); }, del = (i, j) => { let l = own.get(i); if (!l) { l = nb[i].slice(); own.set(i, l); } const k = l.indexOf(j); if (k >= 0) l.splice(k, 1); };
    const made = new Set(); for (let k = 0; k < S.made.length; k += 2) made.add(edgeKey(S.made[k], S.made[k + 1])); const kept = new Set(); for (const t of mv.tris) for (let k = 0; k < 3; k++) kept.add(edgeKey(T[3 * t + k], T[3 * t + (k + 1) % 3]));
    for (const e of gone) if (!kept.has(e)) { const i = Math.floor(e / 2097152), j = e % 2097152; del(i, j); del(j, i); } for (const e of made) { const i = Math.floor(e / 2097152), j = e % 2097152; add(i, j); add(j, i); }
    const ring = (i) => own.get(i) || nb[i], near = new Set(S.made); for (let r = 0; r < 2; r++) for (const i of [...near]) for (const j of ring(i)) near.add(j);
    const L = m.mean, order = [...near]; let min = Infinity, max = 0;
    for (let s = 0; s < 10; s++) for (const i of s & 1 ? order.slice().reverse() : order) {
      let x = 0, y = 0, z = 0; const l = ring(i); for (const j of l) { const ex = P[3 * j] - P[3 * i], ey = P[3 * j + 1] - P[3 * i + 1], ez = P[3 * j + 2] - P[3 * i + 2], q = Math.hypot(ex, ey, ez) || 1, f = 1 - L / q; x += f * ex; y += f * ey; z += f * ez; }
      const g = 1.2 / l.length, nx = nrm[3 * i], ny = nrm[3 * i + 1], nz = nrm[3 * i + 2], d = x * nx + y * ny + z * nz; P[3 * i] += g * (x - d * nx); P[3 * i + 1] += g * (y - d * ny); P[3 * i + 2] += g * (z - d * nz);
    }
    for (const i of near) for (const j of ring(i)) { const q = Math.hypot(P[3 * i] - P[3 * j], P[3 * i + 1] - P[3 * j + 1], P[3 * i + 2] - P[3 * j + 2]) / L; if (q < min) min = q; if (q > max) max = q; }
    const f1 = this.f1 || (this.f1 = fans(D.tris, M.n)), tris = new Set(mv.tris); for (const i of near) for (const t of f1[i]) tris.add(t);
    const sites = new Set(); for (const t of tris) for (let k = 0; k < 3; k++) sites.add(T[3 * t + k]); const wide = new Set(tris); for (const i of sites) for (const t of f1[i]) wide.add(t);
    for (const i of sites) { N[3 * i] = 0; N[3 * i + 1] = 0; N[3 * i + 2] = 0; }
    for (const t of wide) { const a = 3 * T[3 * t], b = 3 * T[3 * t + 1], c = 3 * T[3 * t + 2], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const i of [a, b, c]) if (sites.has(i / 3)) { N[i] += x; N[i + 1] += y; N[i + 2] += z; } }
    for (const i of sites) { const l = Math.hypot(N[3 * i], N[3 * i + 1], N[3 * i + 2]) || 1; N[3 * i] /= l; N[3 * i + 1] /= l; N[3 * i + 2] /= l; }
    const tw = this.TW || (this.TW = new Float64Array(m.tw.length)); tw.set(m.tw); let folded = m.folded; for (const t of wide) for (let k = 0; k < 3; k++) tw[3 * t + k] = turn(P, N, T, 3 * t + k);
    for (const t of tris) folded += away(P, nrm, T, 3 * t) - away(D.P, nrm, D.tris, 3 * t);
    const r = { twist: p95(tw), min, max, folded }; this.rough.set(mv.key, r); return r;
  }
  /** a move in full */
  full(mv) { let r = this.exact.get(mv.key); if (r === undefined) { r = evaluate(this.c, this.M, this.D, this.o, mv); this.exact.set(mv.key, r); } return r; }
  /** may it be suggested: neither number worse, one of them better, the lattice as even as before */
  fits(r) {
    const n = this.now, b = this.base, L = LIMITS, x = shown(r), y = shown(n);
    return r.folded <= n.folded && r.cv <= Math.max(b.cv + L.cv, n.cv) && r.max <= Math.max(b.max + L.len, L.max) && r.min >= Math.min(b.min - L.len, L.min)
      && r.winding <= n.winding + 1e-9 && x.twist <= y.twist && (x.twist < y.twist || x.winding < y.winding);
  }
  /** the pairs first, then one site alone: that one has to be better than every suggested pair in one of the two numbers,
   *  because it costs two singular sites */
  step(ms = 12) {
    const t0 = performance.now();
    if (this.phase === 0) {                                            // every move and its winding
      this.all = moves(this.M); this.todo = this.all.filter(m => m.winding <= this.now.winding + 1e-9); this.k = 0; this.phase = 1; return !this.done;
    }
    if (this.phase === 1) {                                            // a quick look at those that do not wind more
      while (this.k < this.todo.length) { this.look(this.todo[this.k++]); if (performance.now() - t0 > ms) return true; }
      this.queue = this.order(); this.k = 0; this.phase = 2; return true;
    }
    if (this.phase === 2) {                                            // the promising ones in full
      while (this.k < this.queue.length && this.k < FULL) { const mv = this.queue[this.k++], r = this.full(mv); if (r && this.fits(r)) { this.suggested = front([...this.suggested, { mv, r }]); } if (performance.now() - t0 > ms) return true; }
      this.suggested = front(this.suggested, SHOWN); this.phase = 3; return true;
    }
    if (this.phase === 3) { this.todo = this.ones().filter(m => m.winding <= this.now.winding + 1e-9); this.k = 0; this.phase = 4; return true; }   // then the same for one site alone
    if (this.phase === 4) {
      while (this.k < this.todo.length) { this.look(this.todo[this.k++]); if (performance.now() - t0 > ms) return true; }
      this.queue = this.order(); this.k = 0; this.pairs = this.suggested; this.alone = []; this.phase = 5; return true;
    }
    if (this.phase === 5) {
      const over = this.k >= this.queue.length || this.k >= FULL;
      if (!over) { const mv = this.queue[this.k++], r = this.full(mv); if (r && this.fits(r) && !this.pairs.some(p => under(p.r, r))) this.alone = front([...this.alone, { mv, r }]); }
      else { this.phase = 9; this.done = true; }
      this.suggested = [...this.pairs, ...front(this.alone.filter(x => !this.alone.some(y => y !== x && under(y.r, x.r) && !under(x.r, y.r))), ALONE)]; return !over;
    }
    return false;
  }
  /** the moves of one site alone, found when they are first asked for */
  ones() { return this.one || (this.one = this.M ? singles(this.M) : []); }
  /** who is looked at in full first: layer by layer from the front of the quick look, the best winding and the best twist in turn */
  order() {
    const n = this.now, C = this.todo.map(mv => ({ mv, t: this.rough.get(mv.key), w: mv.winding })).filter(x => x.t.folded <= n.folded + 1 && x.t.max < 1.6 && x.t.min > 0.55 && x.t.twist <= n.twist + 0.4 && (x.w < n.winding - 0.5 || x.t.twist < n.twist + 0.1));
    return layered(C, FULL).map(x => x.mv);
  }
  /** by hand: the moves of a singular site, the partner → its rows, the shortest first. A quick look leaves out what tears. */
  hand(site) {
    if (!this.M) return new Map();
    const { val, rim } = this.M, sing = (i) => val[i] !== 6 && !rim[i], out = new Map(); if (!sing(site)) return out;
    for (const mv of this.all) {
      const [a, b] = mv.from; if (mv.far || (a !== site && b !== site) || a === b || !sing(a) || !sing(b)) continue;
      if (!this.holds(mv)) continue;
      const o = a === site ? b : a; if (!out.has(o)) out.set(o, []); out.get(o).push(mv);
    }
    for (const l of out.values()) l.sort((p, q) => p.m - q.m || p.winding - q.winding);
    return out;
  }
  /** the rows between two singular sites, in full */
  rows(a, b) { return (this.hand(a).get(b) || this.alike(a, b)).map(mv => ({ mv, r: this.full(mv) })).filter(x => x.r && this.sound(x.r)); }
  /** by hand, one site alone: the sites beside it that it can step on to */
  steps(site) { const out = new Set(); if (this.M) for (const mv of this.ones()) if (mv.from[0] === site && !out.has(mv.to[0]) && this.holds(mv)) out.add(mv.to[0]); return [...out]; }
  /** the rows that take site a on to b, alone. There can be dozens, one for every place where the new 5 and 7 may lie: the
   *  best few of a quick look, layer by layer */
  alike(a, b) { return layered(this.ones().filter(mv => mv.from[0] === a && mv.to[0] === b && this.holds(mv)).map(mv => ({ mv, t: this.look(mv), w: mv.winding })), ROWS).slice(0, ROWS).map(x => x.mv); }
  /** by hand: neither torn nor folded. A lattice that has a shorter or a longer edge than that already (an ear of the bunny) is
   *  held against its own */
  sound(r) { const n = this.now; return r.folded <= n.folded && r.min >= Math.min(HAND.min, n.min - LIMITS.len) && r.max <= Math.max(HAND.max, n.max + LIMITS.len); }
  holds(mv) { return this.sound(this.look(mv)); }
}
const FULL = 60, SHOWN = 6, ALONE = 3, ROWS = 6;
/** as shown, p is nowhere worse than r */
const under = (p, r) => { const x = shown(p), y = shown(r); return x.twist <= y.twist && x.winding <= y.winding; };
/** of {mv, t: the quick look, w: winding}: those nothing else beats in both numbers, the best winding and the best twist in
 *  turn, then the same of the rest, until there are `most` */
function layered(C, most) {
  const out = []; let rest = [...C].sort((p, q) => p.w - q.w || p.t.twist - q.t.twist);
  while (rest.length && out.length < most) {
    const A = []; let w = NaN, t = Infinity; for (const x of rest) if (x.t.twist < t || (x.t.twist === t && x.w === w)) { A.push(x); t = x.t.twist; w = x.w; }
    const B = [...A].sort((p, q) => p.t.twist - q.t.twist || p.w - q.w), got = new Set(); for (let i = 0; i < A.length; i++) for (const x of [A[i], B[i]]) if (!got.has(x)) { got.add(x); out.push(x); }
    rest = rest.filter(x => !got.has(x));
  }
  return out;
}
/** the suggestions nothing else beats in both numbers, the best winding and the best twist in turn; `most`: at the end, only so many */
function front(L, most = Infinity) {
  const F = L.filter(x => !L.some(y => y !== x && y.r.twist <= x.r.twist && y.r.winding <= x.r.winding && (y.r.twist < x.r.twist || y.r.winding < x.r.winding))), A = [...F].sort((p, q) => p.r.winding - q.r.winding || p.r.twist - q.r.twist), B = [...F].sort((p, q) => p.r.twist - q.r.twist || p.r.winding - q.r.winding), out = [];
  for (let i = 0; i < F.length; i++) for (const x of [A[i], B[i]]) if (!out.some(y => y === x || (shown(y.r).twist === shown(x.r).twist && shown(y.r).winding === shown(x.r).winding))) out.push(x);
  return out.slice(0, most);
}
const lists = (T, n) => { const nb = Array.from({ length: n }, () => []); for (let h = 0; h < T.length; h++) { const i = T[h], j = T[next(h)]; if (!nb[i].includes(j)) nb[i].push(j); if (!nb[j].includes(i)) nb[j].push(i); } return nb; };
const fans = (T, n) => { const f = Array.from({ length: n }, () => []); for (let h = 0; h < T.length; h++) f[T[h]].push((h - h % 3) / 3); return f; };

// ------------------------------------------------------------------ the search behind a message box
/** what the worker does with a message, and what it answers through `post`. The page can run the same thing itself, a few
 *  milliseconds at a time, where a worker cannot be had.
 *    in    {carrier}                          the surface, before the first lattice on it
 *          {start, D, o, base}                a lattice and its smoothing: the search begins again
 *          {hand: site} · {rows: [a, b]}      a click on a singular site, and on a second one or on a site beside it
 *          {stop}
 *    out   {id, now, list, done}              the numbers as they are, the suggestions so far; now is null where the lattice
 *                                             cannot be read as one sheet, and why says 'thin' or 'one-sided'
 *          {id, hand, to, steps} · {id, rows, list}   the partners of a site and the sites it can step on to alone; the rows for one of them
 */
export function engine(post) {
  let c = null, S = null, id = 0, running = false, said = '';
  const ch = new MessageChannel(), out = ({ mv, r }) => ({ key: mv.key, m: mv.m, far: !!mv.far, one: !!mv.one, from: mv.from, to: mv.to, born: mv.born || [], tris: mv.tris, sing: mv.sing, twist: r.twist, winding: r.winding, take: r.take });
  const say = () => { const k = S.suggested.map(x => x.mv.key).join() + S.done; if (k !== said) { said = k; post({ id, now: S.now, list: S.suggested.map(out), done: S.done }); } };
  const go = () => { if (!running) { running = true; ch.port2.postMessage(0); } };
  ch.port1.onmessage = () => { running = false; if (!S || S.done) return; S.step(); say(); if (!S.done) go(); };
  return (q) => {
    if (q.carrier) c = q.carrier;
    if (q.stop) S = null;
    if (q.start) { id = q.start; said = ''; S = new Search(c, q.D, q.o, q.base); post({ id, now: S.now, list: [], done: S.done, why: S.why }); if (!S.done) go(); }
    if (S && q.id === id) {
      if (S.phase === 0) S.step();
      if (q.hand !== undefined) post({ id, hand: q.hand, to: [...S.hand(q.hand).keys()], steps: S.steps(q.hand) });
      if (q.rows) post({ id, rows: q.rows, list: S.rows(...q.rows).map(out) });
    }
  };
}
