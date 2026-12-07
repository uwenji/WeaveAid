// Discretisation, the length functions the workspaces share (Ji, 5 Dec 2026: one data set for lath length, overlap,
// joints and suggested lengths in Assemble and Simulate).
//
//   parseLattice   a lattice file (.obj, .stl) → vertices, triangles, the scale its header gives
//   traceStrands   the strands of the triaxial weave: every lattice edge is a knot, a strand runs from knot to knot
//   strandFrom     a strand a workspace already has (its length and where its knots lie) → a strand for the functions below
//   cutStrand      one strand, a cut length, an overlap (by knots or by length) and a cut rule → pieces and joints
//   nest           the cutting list: which piece is cut from which lath (first fit, longest first)
//   statsOf        piece lengths → how many, shortest, longest, laths, offcut, saw cuts
//   discretise     all strands → pieces, joints, laths and the numbers that describe them
//   suggest        a table of cut lengths at or below the lath
//   candidates     the cut lengths that table looks at
//   toRecord       the discretisation as a record (joints as zones with knot and fraction)
//
// Joints as every workspace reads them (the last part of this file):
//   canonStrands   a workspace's own strands (where their knots lie) → strands with one measure and one way to name them
//   jointsByRule   the pieces of every strand by a cut rule
//   packJoints     the pieces of a workspace's strands → joints another workspace can take
//   unpackJoints   joints packed elsewhere → the pieces of the strands here
//   spansOf        pieces → their place and length along the lattice
//   knotRuns       pieces → runs of whole knots (what Assemble's planner takes)
//   arcOfU, uOfArc a place on a strand as a knot coordinate ↔ as a length from its first knot
//
// Conventions, taken from Assemble (assemble/js/planner.js · cutStrand): a piece covers whole knots q0 … q1 and is
// cut in the middle of the segment before q0 and after q1; at the open end of a strand it runs to the end of the
// strand. An overlap of k knots means two pieces share k knots, so a joint is about k knot spacings long. A ring has
// as many joints as pieces. Lengths are in whatever unit the strands are given in.
//
// The overlap is given by knots (a number, or { mode: 'knots', knots }) or by length ({ mode: 'length', length }: a
// carpenter joint milled into solid timber, Ji 5 Dec 2026). By length a joint is a zone of that length anywhere on
// the strand, both pieces run through the whole zone, and nothing is rounded to knots.
//
// No DOM and no imports: the same text runs in the app, in the try-out page and in Node.

// ------------------------------------------------------------------------------------------------ the lattice
function parseOBJ(text) {
  const V = [], F = []; let scale = null;
  for (const line of text.split(/\r?\n/)) {
    if (line[0] === '#') { const m = /scale\s*=\s*([0-9.eE+-]+)\s*cm/.exec(line); if (m) scale = +m[1]; continue; }
    if (line[0] === 'v' && line[1] === ' ') { const p = line.trim().split(/\s+/); V.push(+p[1], +p[2], +p[3]); }
    else if (line[0] === 'f' && line[1] === ' ') {
      const p = line.trim().split(/\s+/).slice(1).map((s) => { const i = parseInt(s, 10); return i < 0 ? V.length / 3 + i : i - 1; });
      for (let i = 1; i + 1 < p.length; i++) F.push(p[0], p[i], p[i + 1]);                  // a polygon as a fan
    }
  }
  return { V: Float64Array.from(V), F: Int32Array.from(F), scale };
}
function weld(tri) {                                                                         // STL: corners → shared vertices
  let ext = 0; for (let i = 0; i < tri.length; i++) ext = Math.max(ext, Math.abs(tri[i]));
  const q = 1e-6 * (ext || 1), map = new Map(), V = [], F = [];
  for (let i = 0; i < tri.length; i += 3) {
    const key = Math.round(tri[i] / q) + ',' + Math.round(tri[i + 1] / q) + ',' + Math.round(tri[i + 2] / q);
    let id = map.get(key); if (id === undefined) { id = V.length / 3; map.set(key, id); V.push(tri[i], tri[i + 1], tri[i + 2]); }
    F.push(id);
  }
  return { V: Float64Array.from(V), F: Int32Array.from(F), scale: null };
}
function parseSTL(buf) {
  const dv = new DataView(buf), n = buf.byteLength >= 84 ? dv.getUint32(80, true) : 0;
  if (buf.byteLength === 84 + 50 * n && n > 0) {                                             // binary
    const tri = new Float64Array(9 * n);
    for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) tri[9 * t + k] = dv.getFloat32(84 + 50 * t + 12 + 4 * k, true);
    return weld(tri);
  }
  const tri = [], re = /vertex\s+([0-9.eE+-]+)\s+([0-9.eE+-]+)\s+([0-9.eE+-]+)/g, text = new TextDecoder().decode(buf); let m;
  while ((m = re.exec(text))) tri.push(+m[1], +m[2], +m[3]);
  return weld(tri);
}
/** a lattice file → { V, F, scale }: scale is the cm per unit its header names, or null */
export function parseLattice(name, data) {
  if (/\.stl$/i.test(name || '')) return parseSTL(typeof data === 'string' ? new TextEncoder().encode(data).buffer : data);
  return parseOBJ(typeof data === 'string' ? data : new TextDecoder().decode(data));
}

// ------------------------------------------------------------------------------------------------ the strands
/** The strands of the weave on a triangle lattice, lengths in cm (unit = cm per lattice unit).
 *  In a triangle the three edge midpoints are joined in pairs; through a knot a strand goes straight on: it comes
 *  along the edge's one end vertex and leaves along the other. */
export function traceStrands(V, F, unit = 1) {
  const nV = V.length / 3, nT = F.length / 3, eId = new Map(), eV = [], eT = [];
  const key = (a, b) => (a < b ? a * nV + b : b * nV + a);
  const edge = (a, b) => { const k = key(a, b); let e = eId.get(k); if (e === undefined) { e = eV.length / 2; eId.set(k, e); eV.push(Math.min(a, b), Math.max(a, b)); eT.push(-1, -1); } return e; };
  let bad = 0;
  for (let t = 0; t < nT; t++) for (let i = 0; i < 3; i++) { const e = edge(F[3 * t + i], F[3 * t + (i + 1) % 3]); if (eT[2 * e] < 0) eT[2 * e] = t; else if (eT[2 * e + 1] < 0) eT[2 * e + 1] = t; else bad++; }
  const nE = eV.length / 2, mid = new Float64Array(3 * nE), eLen = new Float64Array(nE);
  for (let e = 0; e < nE; e++) { const a = eV[2 * e], b = eV[2 * e + 1]; for (let c = 0; c < 3; c++) mid[3 * e + c] = (V[3 * a + c] + V[3 * b + c]) / 2 * unit; eLen[e] = Math.hypot(V[3 * a] - V[3 * b], V[3 * a + 1] - V[3 * b + 1], V[3 * a + 2] - V[3 * b + 2]) * unit; }
  const seen = new Uint8Array(3 * nT);                                                       // segment 3t + i: round corner i of triangle t
  const corner = (t, v) => (F[3 * t] === v ? 0 : F[3 * t + 1] === v ? 1 : F[3 * t + 2] === v ? 2 : -1);
  /** from segment (t, corner i) out through the edge (corner vertex, x): the knots met, until the lattice ends or the start comes round */
  const walk = (t, i, x, t0, i0) => {
    const out = []; let u = F[3 * t + i];
    for (;;) {
      seen[3 * t + i] = 1;
      const e = edge(u, x); out.push(e);
      const t2 = eT[2 * e] === t ? eT[2 * e + 1] : eT[2 * e]; if (t2 < 0) return { knots: out, ring: false };
      const i2 = corner(t2, x), y = F[3 * t2] + F[3 * t2 + 1] + F[3 * t2 + 2] - u - x;
      if (t2 === t0 && i2 === i0) return { knots: out, ring: true };
      if (i2 < 0 || seen[3 * t2 + i2]) return { knots: out, ring: false };                   // a lattice that is not a clean surface
      t = t2; i = i2; u = x; x = y;
    }
  };
  const strands = [];
  for (let t = 0; t < nT; t++) for (let i = 0; i < 3; i++) {
    if (seen[3 * t + i]) continue;
    const u = F[3 * t + i], n = F[3 * t + (i + 1) % 3], p = F[3 * t + (i + 2) % 3];
    const fw = walk(t, i, n, t, i); let knots;
    if (fw.ring) knots = fw.knots;                                                           // ends on the knot it started from: K knots, K segments
    else { const bw = walk(t, i, p, t, i); knots = [...bw.knots.reverse(), ...fw.knots]; }
    const K = knots.length, pts = new Float64Array(3 * K), arc = new Float64Array(K + 1);
    for (let q = 0; q < K; q++) for (let c = 0; c < 3; c++) pts[3 * q + c] = mid[3 * knots[q] + c];
    const d = (a, b) => Math.hypot(pts[3 * a] - pts[3 * b], pts[3 * a + 1] - pts[3 * b + 1], pts[3 * a + 2] - pts[3 * b + 2]);
    for (let q = 1; q < K; q++) arc[q] = arc[q - 1] + d(q - 1, q);
    arc[K] = fw.ring ? arc[K - 1] + d(K - 1, 0) : arc[K - 1];
    strands.push({ id: strands.length, ring: fw.ring, knots: Int32Array.from(knots), pts, arc, K, length: arc[K] });
  }
  const sorted = Float64Array.from(eLen).sort();
  return { strands, a: sorted[nE >> 1] || 0, nV, nE, nT, nonManifold: bad };
}

/** A strand a workspace holds → the shape the functions below work on. knots: where its knots lie along it, from its
 *  start (rising); length: its whole length (an open strand may run on beyond its last knot); ring: closed on itself,
 *  then length is once round and the first knot lies at knots[0] ≥ 0. */
export function strandFrom(id, knots, length, ring = false) {
  const K = knots.length, arc = new Float64Array(K + 1);
  for (let q = 0; q < K; q++) arc[q] = knots[q];
  arc[K] = ring ? arc[0] + length : Math.max(length, K ? arc[K - 1] : 0);
  if (ring) { const o = arc[0]; for (let q = 0; q <= K; q++) arc[q] -= o; }                 // a ring is measured from its first knot
  return { id, ring: !!ring, K, arc, length: ring ? length : arc[K], lead: ring ? knots[0] || 0 : 0 };
}

// ------------------------------------------------------------------------------------------------ one strand
const posOf = (st) => (q) => { const K = st.K; if (!st.ring) return st.arc[Math.max(0, Math.min(K - 1, q))]; const r = ((q % K) + K) % K; return st.arc[r] + st.length * ((q - r) / K); };
/** where a piece that starts on knot q is cut (before), and one that ends on knot q (after) */
function cuts(st) {
  const pos = posOf(st), K = st.K;
  const before = (q) => (st.ring ? (pos(q - 1) + pos(q)) / 2 : q > 0 ? (st.arc[q - 1] + st.arc[q]) / 2 : 0);
  const after = (q) => (st.ring ? (pos(q) + pos(q + 1)) / 2 : q < K - 1 ? (st.arc[q] + st.arc[q + 1]) / 2 : st.arc[K]);   // (arc[K]: the end of an open strand, at or beyond its last knot)
  return { pos, before, after, len: (q0, q1) => after(q1) - before(q0), last: st.ring ? K - 1 : K - 1 };
}
/** as many knots as fit in T, piece after piece; null when T is too short for the overlap */
function greedy(st, T, k) {
  const c = cuts(st), lastQ = st.ring ? st.K - 1 + k : st.K - 1, out = []; let a = 0;
  for (let guard = 0; guard < 4 * st.K + 8; guard++) {
    let b = a; while (b + 1 <= lastQ && c.len(a, b + 1) <= T + 1e-9) b++;
    if (c.len(a, b) > T + 1e-9) return null;
    out.push([a, b]); if (b >= lastQ) return out;
    const na = b - k + 1; if (na <= a) return null; a = na;
  }
  return null;
}
const spacing = (st) => (st.ring ? st.length / Math.max(1, st.K) : st.K > 1 ? (st.arc[st.K - 1] - st.arc[0]) / (st.K - 1) : st.length);
export const knotSpacing = spacing;
const mk = (st, q0, q1) => { const c = cuts(st); return { q0, q1, s0: c.before(q0), s1: c.after(q1), length: c.len(q0, q1) }; };
function evenKnots(st, S, k, n) {
  const c = cuts(st), sp = spacing(st), j = k * sp, L = st.length, lastQ = st.ring ? st.K - 1 + k : st.K - 1;
  const T = st.ring ? L / n + j : (L + (n - 1) * j) / n, start = [0];
  for (let p = 1; p < n; p++) {
    const ideal = st.ring ? p * L / n : p * (T - j); let best = -1, bd = Infinity;
    for (let q = start[p - 1] + 1; q <= lastQ; q++) { const d = Math.abs(c.before(q) - ideal); if (d < bd) { bd = d; best = q; } else if (c.before(q) > ideal) break; }
    if (best < 0) return null; start.push(best);
  }
  const out = [];
  for (let p = 0; p < n; p++) { const b = p < n - 1 ? start[p + 1] + k - 1 : lastQ; if (b < start[p] || c.len(start[p], b) > S + 1e-9) return null; out.push([start[p], b]); }
  return out;
}
/** One strand → { pieces: [{ q0, q1, s0, s1, length }], joints: [{ s0, s1, knots }] }.
 *  rule 'full': whole cut lengths and one remainder · 'even': the fewest pieces, as equal as the knots allow ·
 *  'one': every piece exactly the cut length, the difference goes into longer overlaps (at most cap × the overlap;
 *  a strand that would need more is cut evenly). Returns null when the cut length is too short for the overlap. */
export function cutStrand(st, S, k, rule = 'even', cap = 3) {
  if (k && typeof k === 'object') { if (k.mode === 'length') return cutByLength(st, S, Math.max(0, +k.length || 0), rule, cap); k = Math.max(0, Math.round(+k.knots || 0)); }
  const full = greedy(st, S, k); if (!full) return null;
  const n = full.length, sp = spacing(st), j = k * sp, L = st.length;
  let pcs;
  if (rule === 'one' && (st.ring || L > S + 1e-9) && j > 0 && S > j) {
    const m = st.ring ? Math.max(1, Math.ceil(L / (S - j) - 1e-9)) : Math.max(2, Math.ceil((L - j) / (S - j) - 1e-9)), nj = st.ring ? m : m - 1, lap = (m * S - L) / nj;
    if (lap <= cap * j + 1e-9) {
      const pos = posOf(st), inside = (s0, s1) => { let c = 0; const hi = st.ring ? 2 * st.K : st.K; for (let q = 0; q < hi; q++) { const x = pos(q); if (x >= s0 - 1e-9 && x <= s1 + 1e-9) c++; else if (x > s1) break; } return c; };
      const pieces = Array.from({ length: m }, (_, p) => { const s0 = st.ring ? p * L / m : p * (S - lap); return { q0: -1, q1: -1, s0, s1: s0 + S, length: S }; });
      const joints = Array.from({ length: nj }, (_, p) => { const nx = pieces[(p + 1) % m], s0 = p + 1 < m ? nx.s0 : nx.s0 + L, s1 = pieces[p].s1; return { s0, s1, knots: inside(s0, s1) }; });
      if (joints.every((jt) => jt.knots >= k)) return { pieces, joints, n: m, one: true };      // every overlap still holds k whole knots
    }
  }
  if (rule === 'full' || n === 1) pcs = full;
  else {
    pcs = evenKnots(st, S, k, n);
    if (!pcs) {                                                                              // the knots do not allow the ideal split: the smallest longest piece
      let lo = L / n, hi = S; for (let it = 0; it < 40; it++) { const m = (lo + hi) / 2, g = greedy(st, m, k); if (g && g.length <= n) hi = m; else lo = m; }
      pcs = greedy(st, hi, k) || full;
    }
  }
  const pieces = pcs.map(([q0, q1]) => mk(st, q0, q1)), nj = st.ring ? pieces.length : pieces.length - 1;
  // full laths: a piece that is not the last one of its strand is the whole cut length, uncut; its end lies up to one
  // knot spacing beyond the overlap
  if (rule === 'full') for (let p = 0; p + 1 < pieces.length; p++) { pieces[p].s1 = pieces[p].s0 + S; pieces[p].length = S; }
  const joints = Array.from({ length: nj }, (_, p) => { const nx = pieces[(p + 1) % pieces.length]; return { s0: p + 1 < pieces.length ? nx.s0 : nx.s0 + L, s1: pieces[p].s1, knots: k }; });
  return { pieces, joints, n: pieces.length, one: false };
}

/** the same three rules with the overlap as a length j: positions are free, a joint is the zone [s0, s1] of length j
 *  (longer under 'one'), and knots says how many knots happen to lie in it */
function cutByLength(st, S, j, rule, cap) {
  const L = st.length; if (!(S > j + 1e-9)) return null;
  const pos = posOf(st), hi = st.ring ? 2 * st.K : st.K, inside = (s0, s1) => { let c = 0; for (let q = 0; q < hi; q++) { const x = pos(q); if (x >= s0 - 1e-9 && x <= s1 + 1e-9) c++; else if (x > s1) break; } return c; };
  const n = st.ring ? Math.max(1, Math.ceil(L / (S - j) - 1e-9)) : Math.max(1, Math.ceil((L - j) / (S - j) - 1e-9)), nj = st.ring ? n : n - 1;
  let pieces, one = false;
  if (!nj) pieces = [{ s0: 0, s1: L, length: L }];
  else if (rule === 'full') {                                                                // whole cut lengths, then what is left
    pieces = []; let a = 0;
    for (let p = 0; p < n; p++) { const end = st.ring ? L + j : L, b = p < n - 1 ? a + S : end; pieces.push({ s0: a, s1: b, length: b - a }); a = b - j; }
  } else {
    const lap = (n * S - L) / nj; one = rule === 'one' && j > 0 && lap <= cap * j + 1e-9;
    const T = one ? S : (L + nj * j) / n, step = st.ring ? L / n : (L - T) / (n - 1 || 1);
    pieces = Array.from({ length: n }, (_, p) => ({ s0: p * step, s1: p * step + T, length: T }));
  }
  const joints = Array.from({ length: nj }, (_, p) => { const nx = pieces[(p + 1) % n], s0 = p + 1 < n ? nx.s0 : nx.s0 + L, s1 = pieces[p].s1; return { s0, s1, knots: inside(s0, s1) }; });
  return { pieces: pieces.map((p) => ({ q0: -1, q1: -1, ...p })), joints, n, one };
}

// ------------------------------------------------------------------------------------------------ the cutting list
/** pieces (cm) into laths of one length: first fit, longest first → [{ pieces: [index…], used, offcut }] */
export function nest(lengths, lath) {
  const order = lengths.map((L, i) => i).sort((a, b) => lengths[b] - lengths[a]), bars = [];
  for (const i of order) {
    const L = lengths[i]; let bar = bars.find((b) => b.left >= L - 1e-6);
    if (!bar) { bar = { pieces: [], used: 0, left: lath, over: L > lath + 1e-6 }; bars.push(bar); }
    bar.pieces.push(i); bar.used += L; bar.left -= L; if (bar.over) bar.left = -1;
  }
  return bars.map((b) => ({ pieces: b.pieces, used: b.used, offcut: Math.max(0, lath - b.used), over: b.over }));
}

/** piece lengths and a lath length → the numbers that describe them: how many, shortest and longest, the laths they
 *  are cut from, the offcut in percent of those laths, the saw cuts, and how many pieces are longer than a lath */
export function statsOf(lengths, lath) {
  if (!lengths.length) return { pieces: 0, shortest: 0, longest: 0, mean: 0, laths: 0, offcutPct: 0, sawCuts: 0, over: 0 };
  const bars = nest(lengths, lath), total = lengths.reduce((a, b) => a + b, 0), fit = bars.filter((b) => !b.over);
  return {
    pieces: lengths.length, shortest: Math.min(...lengths), longest: Math.max(...lengths), mean: total / lengths.length, laths: bars.length,
    offcutPct: fit.length ? 100 * fit.reduce((a, b) => a + b.offcut, 0) / (fit.length * lath) : 0,
    sawCuts: bars.reduce((a, b) => a + b.pieces.length - (b.offcut < 0.05 ? 1 : 0), 0), over: bars.filter((b) => b.over).length,
  };
}

// ------------------------------------------------------------------------------------------------ the whole lattice
/** strands → the discretisation at one lath length, cut length, overlap and rule; null when the cut length is too short */
export function discretise(strands, { lath = 100, cut = lath, overlap = 2, rule = 'even', cap = 3 } = {}) {
  const S = Math.min(cut, lath), pieces = [], joints = []; let oneStrands = 0, cutStrands = 0;
  for (const st of strands) {
    const r = cutStrand(st, S, overlap, rule, cap); if (!r) return null;
    if (r.n > 1 || st.ring) cutStrands++; if (r.one) oneStrands++;
    r.pieces.forEach((p, i) => pieces.push({ id: pieces.length, strand: st.id, n: i, of: r.n, ...p }));
    for (const jt of r.joints) joints.push({ strand: st.id, ...jt });
  }
  const len = pieces.map((p) => p.length), laths = nest(len, lath), total = len.reduce((a, b) => a + b, 0), mean = total / len.length;
  laths.forEach((b, i) => b.pieces.forEach((pi) => { pieces[pi].lath = i; }));
  const lapLen = joints.map((jt) => jt.s1 - jt.s0);
  const ov = overlap && typeof overlap === 'object' ? (overlap.mode === 'length' ? { mode: 'length', length: +overlap.length || 0 } : { mode: 'knots', knots: Math.round(+overlap.knots || 0) }) : { mode: 'knots', knots: overlap };
  return {
    lath, cut: S, overlap: ov, rule, pieces, joints, laths,
    stats: {
      strands: strands.length, pieces: pieces.length, joints: joints.length, shortest: Math.min(...len), longest: Math.max(...len), mean,
      sd: Math.sqrt(len.reduce((a, b) => a + (b - mean) ** 2, 0) / len.length), material: total, laths: laths.length,
      offcut: laths.length * lath - total, offcutPct: 100 * (laths.length * lath - total) / (laths.length * lath),
      sawCuts: laths.reduce((a, b) => a + b.pieces.length - (b.offcut < 0.05 ? 1 : 0), 0), fullLaths: len.filter((L) => Math.abs(L - lath) < 0.05).length,
      lapMean: lapLen.length ? lapLen.reduce((a, b) => a + b, 0) / lapLen.length : 0, lapMax: lapLen.length ? Math.max(...lapLen) : 0, oneStrands, cutStrands,
    },
  };
}
/** the cut lengths worth a look, never above the lath: the lath ÷ 1, ÷ 2, ÷ 3 and steps of a tenth between → [[cut, mark]] */
export function candidates(lath) {
  const r1 = (x) => Math.round(x * 10) / 10, cand = new Map(); for (let f = 10; f >= 3; f--) cand.set(r1(lath * f / 10), '');
  cand.set(lath, '÷ 1'); cand.set(r1(lath / 2), '÷ 2'); cand.set(r1(lath / 3), '÷ 3');
  return [...cand].sort((a, b) => b[0] - a[0]);
}
export function suggest(strands, { lath = 100, overlap = 2, rule = 'even', cap = 3 } = {}) {
  return candidates(lath).map(([cut, mark]) => { const d = discretise(strands, { lath, cut, overlap, rule, cap }); return { cut, mark, stats: d ? d.stats : null }; });
}
/** the record of the proposal: joints as zones with (knot, fraction) ends, pieces, the cutting list */
export function toRecord(strands, d, extra = {}) {
  const r2 = (x) => Math.round(x * 100) / 100;
  const kt = (st, s) => { const pos = posOf(st), hi = st.ring ? 2 * st.K : st.K - 1; let q = 0; while (q + 1 <= hi && pos(q + 1) <= s + 1e-9) q++; const span = pos(q + 1) - pos(q); return { k: st.ring ? q % st.K : q, t: span > 0 ? r2((s - pos(q)) / span) : 0 }; };
  const by = d.rule === 'one' ? 'one length' : d.rule;
  return {
    ...extra, lath: { length: d.lath }, cut: { length: d.cut, rule: by }, overlap: d.overlap,
    strands: strands.map((st) => ({ id: st.id, ring: st.ring, length: r2(st.length), knots: Array.from(st.arc.subarray(0, st.K), r2) })),
    joints: d.joints.map((jt) => { const st = strands[jt.strand]; return { strand: jt.strand, s0: r2(jt.s0), s1: r2(jt.s1), from: kt(st, jt.s0), to: kt(st, jt.s1), knots: jt.knots, by: 'rule' }; }),
    pieces: d.pieces.map((p) => ({ id: p.id, strand: p.strand, s0: r2(p.s0), s1: r2(p.s1), length: r2(p.length), lath: p.lath })),
    laths: d.laths.map((b) => ({ pieces: b.pieces, offcut: r2(b.offcut) })),
  };
}

// ------------------------------------------------------------------------------------------------ joints, shared
// (Ji, 6 Dec 2026: "both assembly and simulation take the assembly joint and vice versa")
//
// A place on a strand is a knot coordinate u: u = 3 is knot 3, u = 3.5 the middle of the segment to knot 4. A piece
// is a span [u0, u1], and consecutive pieces of a strand share the span of their joint. On an open strand the first
// piece starts at 0 and the last one ends at K − 1: the ends of the strand, whatever a workspace lets stick out beyond
// them. On a ring u runs on past K, the first piece starts in [0, K) and the last one ends where the first began or
// beyond (its lap over the first is the ring's last joint). Lengths are measured along the lattice, from knot to
// knot: one measure for every workspace.
//
// The workspaces number and turn their strands differently, so packed joints name a strand by where its first two
// knots lie, in the box of all knots: neither the unit nor the size of a workspace's model matters.

const r4 = (x) => Math.round(x * 1e4) / 1e4, r9 = (x) => Math.round(x * 1e9) / 1e9;
/** a workspace's own strands → { strands: [{ id, ring, K, E, P, arc, length }], passes, pts, spacing, tol }.
 *  raw: [{ id, ring, E: the lattice edge of every knot, X: Float64Array(3K), where the knots lie }]; cm: centimetres
 *  per unit of X. P: the knots in the box of all knots; arc[q]: centimetres from knot 0 to knot q along the lattice
 *  (arc[K]: once round a ring; the last knot of an open strand again); spacing: the mean knot distance. */
export function canonStrands(raw, cm = 1) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const r of raw) for (let i = 0; i < r.X.length; i++) { const c = i % 3, v = r.X[i]; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; }
  const d = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 1e-12), c0 = lo.map((v, c) => (v + hi[c]) / 2);
  const passes = new Map(), pts = []; let total = 0, nseg = 0;
  const strands = raw.map((r, s) => {
    const K = r.E.length, P = new Float64Array(3 * K), arc = new Float64Array(K + 1);
    for (let i = 0; i < 3 * K; i++) P[i] = (r.X[i] - c0[i % 3]) / d;
    const dist = (a, b) => Math.hypot(r.X[3 * a] - r.X[3 * b], r.X[3 * a + 1] - r.X[3 * b + 1], r.X[3 * a + 2] - r.X[3 * b + 2]) * cm;
    for (let q = 1; q < K; q++) arc[q] = arc[q - 1] + dist(q - 1, q);
    arc[K] = K > 1 && r.ring ? arc[K - 1] + dist(K - 1, 0) : arc[Math.max(0, K - 1)];
    if (K > 1) { total += arc[K]; nseg += r.ring ? K : K - 1; }
    for (let i = 0; i < K; i++) { let l = passes.get(r.E[i]); if (!l) { passes.set(r.E[i], l = []); pts.push([r.E[i], P[3 * i], P[3 * i + 1], P[3 * i + 2]]); } l.push([s, i]); }
    return { id: r.id, ring: !!r.ring, K, E: r.E, P, arc, length: arc[K] };
  });
  const spacing = nseg ? total / nseg : 0;
  return { strands, passes, pts, spacing, tol: 0.2 * (spacing / cm) / d || 1e-6 };
}
/** centimetres from knot 0 to the place u (on a ring u may be any number: it runs on round) */
export function arcOfU(st, u) {
  const K = st.K; if (K < 2) return 0;
  if (!st.ring) { const x = Math.max(0, Math.min(K - 1, u)), q = Math.min(K - 2, Math.floor(x)); return st.arc[q] + (x - q) * (st.arc[q + 1] - st.arc[q]); }
  const t = Math.floor(u / K), x = u - t * K, q = Math.min(K - 1, Math.floor(x)); return t * st.length + st.arc[q] + (x - q) * (st.arc[q + 1] - st.arc[q]);
}
/** the place u that lies s centimetres from knot 0 */
export function uOfArc(st, s) {
  const K = st.K; if (K < 2) return 0;
  if (!st.ring) { const x = Math.max(0, Math.min(st.arc[K - 1], s)); let q = 0; while (q < K - 2 && st.arc[q + 1] <= x) q++; const span = st.arc[q + 1] - st.arc[q]; return q + (span > 0 ? (x - st.arc[q]) / span : 0); }
  const t = Math.floor(s / st.length + 1e-12), x = Math.max(0, s - t * st.length); let q = 0; while (q < K - 1 && st.arc[q + 1] <= x) q++; const span = st.arc[q + 1] - st.arc[q]; return t * K + q + (span > 0 ? Math.min(1, (x - st.arc[q]) / span) : 0);
}
/** a strand that is one piece */
const wholeOf = (st) => [[0, st.ring ? st.K : Math.max(0, st.K - 1)]];
/** the way along a strand that every workspace finds: from its end that comes first by x, y, z; on a ring from its
 *  knot that comes first, towards the neighbour that comes first (a ring that passes its first knot twice: the pass
 *  whose next knots come first) → { o, d } */
function wayOf(st) {
  const K = st.K, P = st.P, cmp = (i, j) => { for (let c = 0; c < 3; c++) { const a = P[3 * i + c], b = P[3 * j + c]; if (a < b - 1e-7) return -1; if (a > b + 1e-7) return 1; } return 0; };
  if (!st.ring) return cmp(K - 1, 0) < 0 ? { o: K - 1, d: -1 } : { o: 0, d: 1 };
  let o = 0; for (let i = 1; i < K; i++) if (cmp(i, o) < 0) o = i;
  let best = null; const ix = (i) => ((i % K) + K) % K;
  for (let i = 0; i < K; i++) { if (cmp(i, o)) continue; for (const d of [1, -1]) {
    if (!best) { best = { o: i, d }; continue; }
    for (let q = 1; q < K; q++) { const c = cmp(ix(i + q * d), ix(best.o + q * best.d)); if (c < 0) best = { o: i, d }; if (c) break; }
  } }
  return best;
}
/** Pieces counted along a way of the strand (from its knot o, in the direction d = 1 or −1) → by the strand's own
 *  knots, in order. A ring: every piece starts in [0, K), the one that starts first comes first. */
export function ownPieces(st, pcs, o = 0, d = 1) {
  const K = st.K; let out = pcs.map(([a, b]) => (d > 0 ? [o + a, o + b] : [o - b, o - a]));
  if (st.ring) out = out.map(([a, b]) => { const sh = Math.floor(a / K + 1e-9) * K; return [a - sh, b - sh]; });
  else out = out.map(([a, b]) => [Math.max(0, a), Math.min(K - 1, b)]);
  out.sort((x, y) => x[0] - y[0]);
  if (!st.ring && out.length) { out[0][0] = 0; out[out.length - 1][1] = Math.max(0, K - 1); }
  return out;
}
const ownWay = ownPieces;
/** The pieces of every strand by a cut rule: s = { cut, overlap: { mode, knots, length }, rule: 'even' | 'full' |
 *  'one' }, lengths in centimetres. Every workspace gets the same pieces for the same lattice.
 *  → { per: [[[u0, u1], …]] by strand, bad: the cut length is too short for the overlap on some strand (left whole) } */
export function jointsByRule(C, s) {
  const ov = s.overlap && s.overlap.mode === 'length' ? { mode: 'length', length: +s.overlap.length || 0 } : { mode: 'knots', knots: Math.max(0, Math.round(+(s.overlap && s.overlap.knots) || 0)) };
  let bad = false;
  const per = C.strands.map((st) => {
    const K = st.K; if (K < 2) return wholeOf(st);
    const { o, d } = wayOf(st), n = st.ring ? K : K - 1, T = { ring: st.ring, K, arc: new Float64Array(K + 1), length: st.length };
    for (let q = 0; q < n; q++) { const i = d > 0 ? (o + q) % K : (((o - q - 1) % K) + K) % K; T.arc[q + 1] = T.arc[q] + (st.arc[i + 1] - st.arc[i]); }
    if (!st.ring) T.arc[K] = T.arc[K - 1];
    const r = cutStrand(strandFrom(st.id, T.arc.subarray(0, K), T.length, st.ring), s.cut, ov, s.rule);
    if (!r) { bad = true; return wholeOf(st); }
    return ownWay(st, r.pieces.map((p) => [uOfArc(T, p.s0), uOfArc(T, p.s1)]), o, d);
  });
  return { per, bad };
}
/** the pieces of a workspace's strands (per[s]: [[u0, u1], …] by the strand's own knots; nothing: one piece) → joints
 *  for the other workspaces: { …extra, spacing, strands: [{ K, ring, p0, p1, pieces }], pieces, joints } */
export function packJoints(C, per, extra = {}) {
  let pieces = 0, joints = 0;
  const strands = C.strands.map((st, s) => {
    const pcs = (per && per[s] && per[s].length ? per[s] : wholeOf(st)).map(([a, b]) => [r9(a), r9(b)]), k1 = st.K > 1 ? 3 : 0;
    pieces += pcs.length; joints += st.ring ? pcs.length : pcs.length - 1;
    return { K: st.K, ring: st.ring, p0: [st.P[0], st.P[1], st.P[2]], p1: [st.P[k1], st.P[k1 + 1], st.P[k1 + 2]], pieces: pcs };
  });
  return { ...extra, spacing: r4(C.spacing), strands, pieces, joints };
}
/** joints packed by a workspace → the pieces of each strand here; null when they belong to another lattice (or to
 *  this one at another size) */
export function unpackJoints(C, J) {
  if (!J || !Array.isArray(J.strands) || J.strands.length !== C.strands.length) return null;
  if (J.spacing > 0 && Math.abs(J.spacing - C.spacing) > 0.005 * C.spacing) return null;                    // the same lattice at another size: the lengths are others
  const at = (p) => { let best = -1, bd = C.tol * C.tol; for (let i = 0; i < C.pts.length; i++) { const t = C.pts[i], dd = (t[1] - p[0]) ** 2 + (t[2] - p[1]) ** 2 + (t[3] - p[2]) ** 2; if (dd < bd) { bd = dd; best = i; } } return best < 0 ? null : C.passes.get(C.pts[best][0]); };
  const per = new Array(C.strands.length).fill(null);
  for (const js of J.strands) {
    const A = at(js.p0), B = at(js.p1); if (!A || !B || !Array.isArray(js.pieces) || !js.pieces.length) return null;
    let hit = null;
    for (const [s, i] of A) {
      const st = C.strands[s]; if (per[s] || st.K !== js.K || st.ring !== !!js.ring) continue;
      if (st.K < 2) { hit = [s, i, 1]; break; }
      for (const [s2, i2] of B) { if (s2 !== s) continue; if (i2 === (st.ring ? (i + 1) % st.K : i + 1)) hit = [s, i, 1]; else if (i2 === (st.ring ? (i - 1 + st.K) % st.K : i - 1)) hit = [s, i, -1]; if (hit) break; }
      if (hit) break;
    }
    if (!hit) return null;
    per[hit[0]] = ownWay(C.strands[hit[0]], js.pieces, hit[1], hit[2]);
  }
  return per.every(Boolean) ? per : null;
}
/** the same pieces on the strands of C? (within a twentieth of a knot distance; on a ring whichever comes first) */
export function samePieces(C, a, b, tol = 0.05) {
  if (!a || !b) return false;
  for (let s = 0; s < C.strands.length; s++) {
    const st = C.strands[s], x = a[s] && a[s].length ? a[s] : wholeOf(st), y = b[s] && b[s].length ? b[s] : wholeOf(st), n = x.length; if (y.length !== n) return false;
    const eq = (r) => { for (let j = 0; j < n; j++) { const p = x[j], q = y[(j + r) % n]; let d = p[0] - q[0]; if (st.ring) d -= Math.round(d / st.K) * st.K; if (Math.abs(d) > tol || Math.abs((p[1] - p[0]) - (q[1] - q[0])) > 2 * tol) return false; } return true; };
    if (!eq(0) && !(st.ring && n > 1 && (eq(1) || eq(n - 1)))) return false;
  }
  return true;
}
/** the pieces with their place and length along the lattice, in centimetres:
 *  [{ s, id, ring, K, length, pieces: [{ n, u0, u1, s0, s1, length }] }] */
export function spansOf(C, per) {
  return C.strands.map((st, s) => ({ s, id: st.id, ring: st.ring, K: st.K, length: st.length,
    pieces: (per && per[s] && per[s].length ? per[s] : wholeOf(st)).map(([u0, u1], n) => { const s0 = arcOfU(st, u0), s1 = arcOfU(st, u1); return { n, u0, u1, s0, s1, length: s1 - s0 }; }) }));
}
/** The pieces as runs of whole knots, for a planner that weaves from knot to knot: per strand [{ i0, i1 }] in order
 *  (a ring: running on past K − 1), the knots a piece covers; two consecutive runs share the knots of their joint,
 *  every run keeps one knot that is its alone, a piece without a knot goes into the one before it. */
export function knotRuns(C, per) {
  return C.strands.map((st, s) => {
    const K = st.K, src = per && per[s]; if (!src || !src.length || K < 2) return null;
    let a = [], b = [];
    for (const [u0, u1] of src) { const i0 = Math.ceil(u0 - 1e-6), i1 = Math.floor(u1 + 1e-6); if (i1 < i0) { if (b.length) b[b.length - 1] = Math.max(b[b.length - 1], i1); continue; } a.push(i0); b.push(i1); }
    if (!a.length) return null;
    let n = a.length;
    if (!st.ring) { a[0] = 0; b[n - 1] = K - 1; } else if (b[n - 1] < a[0] + K - 1) b[n - 1] = a[0] + K - 1;
    // a knot of its own for every run: the knot in its middle, and no joint reaches it
    const mid = a.map((x, j) => Math.round((x + b[j]) / 2));
    for (let j = 1; j < n; j++) if (mid[j] <= mid[j - 1]) mid[j] = mid[j - 1] + 1;
    if (mid[n - 1] > (st.ring ? mid[0] + K - 1 : K - 1)) return null;                        // more pieces than knots
    const midOf = (j) => (j < 0 ? mid[j + n] - K : j >= n ? mid[j - n] + K : mid[j]);
    for (let j = 0; j < n; j++) {
      if (st.ring || j > 0) a[j] = Math.max(a[j], midOf(j - 1) + 1);
      if (st.ring || j < n - 1) b[j] = Math.min(b[j], midOf(j + 1) - 1);
      a[j] = Math.min(a[j], mid[j]); b[j] = Math.max(b[j], mid[j]);
    }
    for (let j = 0; j < n; j++) { const nx = j < n - 1 ? a[j + 1] : st.ring ? a[0] + K : K; if (nx > b[j] + 1) b[j] = nx - 1; }   // no gap between two runs
    return a.map((i0, j) => ({ i0, i1: b[j] }));
  });
}

