// The lattice as a file: what the three workspaces hand to each other.
//
// A lattice is a triangle mesh: its vertices are the sites, its edges become the knots. On disk it is an OBJ whose first
// comment line carries the lattice edge a and the scale (centimetres per model unit), as TryTriWeave writes it and
// WeaveTogether reads it; WeaveSim also takes STL. This module reads just enough of such a file to describe it
// (sites, triangles, a, scale, size) and writes an OBJ from arrays. The workspaces keep their own readers.

const dec = new TextDecoder();

/** the header line of an OBJ (the first comment) and what it says */
export function readHeader(text) {
  const m = /^[ \t]*#[ \t]*(\S.*)$/m.exec(text.slice(0, 4000)), header = m ? m[1].trim() : '';
  const meta = {};
  const ma = /\ba\s*=\s*([0-9.]+)/.exec(header); if (ma) meta.a = +ma[1];
  const ms = /\bscale\s*=\s*([0-9.]+(?:e[-+]?\d+)?)\s*cm/i.exec(header); if (ms && +ms[1] > 0) meta.scale = +ms[1];
  const mn = /^(?:LocalSH|GlobalSH|Weave)\s+([^:]+):/.exec(header); if (mn) meta.name = mn[1].trim();
  return { header, meta };
}

function parseOBJ(text) {
  const V = [], F = [];
  for (const raw of text.split(/\r?\n/)) {
    const c = raw.charCodeAt(0);
    if (c === 118 && raw.charCodeAt(1) === 32) { const p = raw.trim().split(/\s+/); V.push(+p[1], +p[2], +p[3]); }
    else if (c === 102 && raw.charCodeAt(1) === 32) {
      const p = raw.trim().split(/\s+/), nv = V.length / 3, ids = p.slice(1).map(s => { const k = parseInt(s, 10); return k < 0 ? nv + k : k - 1; });
      for (let i = 1; i + 1 < ids.length; i++) F.push(ids[0], ids[i], ids[i + 1]);
    }
  }
  return { V: Float64Array.from(V), F: Int32Array.from(F) };
}

function parseSTL(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let tri = [];
  const nBin = bytes.byteLength >= 84 ? dv.getUint32(80, true) : -1;
  if (nBin >= 0 && 84 + 50 * nBin === bytes.byteLength) {
    for (let t = 0; t < nBin; t++) for (let k = 0; k < 9; k++) tri.push(dv.getFloat32(84 + 50 * t + 12 + 4 * k, true));
  } else {
    const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g, text = dec.decode(bytes); let m;
    while ((m = re.exec(text))) tri.push(+m[1], +m[2], +m[3]);
  }
  // weld the loose corners (to a millionth of the size)
  let lo = Infinity, hi = -Infinity; for (const v of tri) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const q = 1e6 / Math.max(hi - lo, 1e-12), ids = new Map(), V = [], F = [];
  for (let i = 0; i < tri.length; i += 3) {
    const key = `${Math.round(tri[i] * q)},${Math.round(tri[i + 1] * q)},${Math.round(tri[i + 2] * q)}`;
    let id = ids.get(key); if (id === undefined) { id = V.length / 3; ids.set(key, id); V.push(tri[i], tri[i + 1], tri[i + 2]); }
    F.push(id);
  }
  return { V: Float64Array.from(V), F: Int32Array.from(F) };
}

const median = (a) => { if (!a.length) return 0; const s = Float64Array.from(a).sort(); return s[s.length >> 1]; };

/** describe a lattice file: { sites, triangles, a (model units; from the header, or the median edge), scale (cm per
 *  model unit, or null when the file does not say), size [x, y, z] in model units, header } */
export function describe(fileName, bytes) {
  const isSTL = /\.stl$/i.test(fileName || '');
  const text = isSTL ? '' : dec.decode(bytes);
  const { V, F } = isSTL ? parseSTL(bytes) : parseOBJ(text);
  const { header, meta } = isSTL ? { header: '', meta: {} } : readHeader(text);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < V.length; i += 3) for (let c = 0; c < 3; c++) { const v = V[i + c]; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; }
  let a = meta.a || 0;
  if (!a && F.length) {
    const len = [], n = Math.min(F.length / 3, 4000);
    for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { const i = 3 * F[3 * t + k], j = 3 * F[3 * t + (k + 1) % 3]; len.push(Math.hypot(V[i] - V[j], V[i + 1] - V[j + 1], V[i + 2] - V[j + 2])); }
    a = median(len);
  }
  return { sites: V.length / 3, triangles: F.length / 3, a, scale: meta.scale ?? null, size: V.length ? [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] : [0, 0, 0], header, headerName: meta.name || '' };
}

/** an OBJ with the hand-over header, from arrays (V: 3 numbers per site, F: 3 indices per triangle, 0-based) */
export function writeOBJ({ name, V, F, a, scale }) {
  const out = [`# Weave ${String(name || 'lattice').replace(/[:\n\r]/g, ' ')}:${a > 0 ? ` a = ${(+a).toFixed(4)},` : ''} scale = ${+(+(scale > 0 ? scale : 1)).toPrecision(7)} cm/unit`];
  for (let i = 0; i < V.length; i += 3) out.push(`v ${(+V[i]).toFixed(6)} ${(+V[i + 1]).toFixed(6)} ${(+V[i + 2]).toFixed(6)}`);
  for (let t = 0; t < F.length; t += 3) out.push(`f ${F[t] + 1} ${F[t + 1] + 1} ${F[t + 2] + 1}`);
  return out.join('\n') + '\n';
}

/** a cheap fingerprint of numbers that change when a lattice changes (positions, connectivity) */
export function fingerprint(...arrays) {
  let h = 0;
  for (const A of arrays) { if (!A) continue; const n = A.length; h = (h * 31 + n) % 1e15; for (let i = 0; i < n; i++) h = (h + A[i] * ((i % 251) + 1)) % 1e15; }
  return Math.round(h * 1e3) / 1e3;
}

export const safeName = (s) => String(s || 'lattice').replace(/\.(obj|stl)$/i, '').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'lattice';
