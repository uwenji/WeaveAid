// Test fit · the measurements of one physical test: the UTM record of the probe and the slip file of the tracked knots.
// No DOM and no files here: every function takes text or parsed JSON, so the same code runs in the page and in Node
// (tools/testfit.mjs). Lengths of the files are mm, forces N, times s.
//
//   parseUTM(text)            the Mecmesin "DataOnly" CSV: Load (N);Time (s);Displacement (mm);…  -> {t, d, f, tare}
//   parseSlides(text | doc)   the slide-tracking app's <name>.slides.json (format 'weavesim-slides') or its .slides.csv
//                             -> {info, sets: {K11: {knot, overSign, underSign, t, travel, over, under, …}}}
//   forceTargets / slideTargets   the measurement at the points of the replay's schedule (cycle, branch, travel)
//   forceMisfit / slideMisfit     how far one replay is from them
//   series(test, run)             both at the points of the test, as arrays for a chart
//
// A knot is named by its mesh edge, as the view labels it (c75 -> 75). A tape set is named as the tracker names it (K11).

const num = (s) => { const v = parseFloat(String(s).replace(',', '.')); return Number.isFinite(v) ? v : NaN; };
const NUM = (v) => (v == null || v === '' ? NaN : +v);

// ------------------------------------------------------------------------------------------------ the schedule
/** travel schedule of a cyclic test: 0 -> dmax -> 0, `cycles` times, n increments a branch
 *  -> [{cycle, branch: 'load' | 'unload', d}] (the start d = 0 is not in the list) */
export function schedule(dmax, n, cycles) {
  const out = [];
  for (let c = 0; c < cycles; c++) {
    for (let i = 1; i <= n; i++) out.push({ cycle: c, branch: 'load', d: dmax * i / n });
    for (let i = n - 1; i >= 0; i--) out.push({ cycle: c, branch: 'unload', d: dmax * i / n });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ the UTM record
/** UTM record -> {t, d [mm], f [N], tare, raw0, none}. The tare (mean load before the crosshead moves) is taken off. */
export function parseUTM(text) {
  if (!text) return { t: [0, 1], d: [0, 0], f: [0, 0], tare: 0, none: true };
  const t = [], d = [], f = [];
  for (const line of String(text).replace(/^\uFEFF/, '').split(/\r?\n/).slice(1)) {
    const c = line.split(';'); if (c.length < 3) continue;
    const F = num(c[0]), T = num(c[1]), D = num(c[2]);
    if ([F, T, D].every(Number.isFinite)) { t.push(T); d.push(D); f.push(F); }
  }
  if (t.length < 2) throw new Error('no rows read from the UTM file (expected "Load (N);Time (s);Displacement (mm);…" with semicolons)');
  let tare = 0, n = 0; for (let i = 0; i < t.length && d[i] <= 0; i++) { tare += f[i]; n++; }
  tare = n ? tare / n : 0;
  return { t, d, f: f.map(v => v - tare), tare };
}
/** the text of a UTM record with its head and every `every`-th row: enough for a chart, a tenth of the points to draw */
export function thinUTM(text, every = 10) {
  const lines = String(text || '').split(/\r?\n/), first = lines.findIndex(l => /^\s*-?\d/.test(l));
  return first < 0 ? String(text || '') : lines.filter((l, i) => i < first || ((i - first) % every === 0 && l)).join('\n');
}
/** turning times of the crosshead: [t0, tmax1, tmin1, tmax2, …, tend] */
export function turningTimes(u, band = 2.0) {
  const out = [u.t[0]]; let rising = true, ext = u.d[0], iext = 0;
  for (let i = 1; i < u.t.length; i++) {
    if (rising) { if (u.d[i] > ext) { ext = u.d[i]; iext = i; } else if (ext - u.d[i] > band) { out.push(u.t[iext]); rising = false; ext = u.d[i]; iext = i; } }
    else { if (u.d[i] < ext) { ext = u.d[i]; iext = i; } else if (u.d[i] - ext > band) { out.push(u.t[iext]); rising = true; ext = u.d[i]; iext = i; } }
  }
  out.push(u.t[u.t.length - 1]);
  return out;
}
/** which {cycle, branch} a UTM time belongs to */
export function phaseOf(time, tt) {
  for (let k = 0; k + 1 < tt.length; k++) if (time >= tt[k] && time <= tt[k + 1]) return { cycle: k >> 1, branch: k % 2 === 0 ? 'load' : 'unload' };
  return null;
}
/** the record in a few numbers, for a readout and for the checks */
export function utmSummary(u) {
  if (u.none) return { none: true };
  const tt = turningTimes(u), n = u.t.length, dur = u.t[n - 1] - u.t[0];
  let peak = 0, dmax = 0; for (let i = 0; i < n; i++) { peak = Math.max(peak, Math.abs(u.f[i])); dmax = Math.max(dmax, u.d[i]); }
  const at = (time) => { let s = 0, k = 0; for (let i = 0; i < n; i++) if (Math.abs(u.t[i] - time) <= 0.25) { s += u.f[i]; k++; } return k ? s / k : NaN; };
  const cycles = Math.max(1, (tt.length - 1) >> 1);
  const ends = []; for (let k = 2; k < tt.length; k += 2) ends.push(at(tt[k]));            // force where each return ends
  return { rows: n, seconds: dur, rate: (n - 1) / dur, cycles, dmax, peak, turns: tt, speed: tt.length > 1 ? dmax / (tt[1] - tt[0]) : NaN, tare: u.tare, return_ends: ends };
}

// ------------------------------------------------------------------------------------------------ the slip file
function emptySet(set) { return { set, knot: null, overSign: 0, underSign: 0, t: [], travel: [], force: [], over: [], under: [], fit: [], angle: [], u1: [], u2: [], curved: [], frame: [] }; }
function knotId(v) { if (v == null || v === '') return null; const m = /\d+/.exec(String(v)); return m ? +m[0] : null; }

/** the slip file as text (JSON or CSV) or as a parsed JSON document
 *  -> {info: {name, format, model, camera, thickness_mm, thickness_correction, zero_frame, zero_to, sync, frames},
 *      sets: {K11: {set, knot, overSign, underSign, t (UTM time), travel, force, over, under, fit, angle, u1, u2, curved, frame}}}
 *  The slides are as the file has them: zeroOnRest() counts them from the frames before the travel starts. */
export function parseSlides(src) {
  if (src && typeof src === 'object') return fromSlidesDoc(src);
  const text = String(src || '').replace(/^\uFEFF/, '').trim();
  if (!text) return { info: { none: true }, sets: {} };
  if (text[0] === '{') {
    // Python writes NaN and Infinity as bare words, which JSON does not have (the tracker did so for a camera made from a
    // focal length, up to Dec 2026): read them as null
    let doc; try { doc = JSON.parse(text); } catch (e) { doc = JSON.parse(text.replace(/(^|[\[,:\s])(-?Infinity|NaN)(?=\s*[,\]}])/g, '$1null')); doc._repaired = 'NaN or Infinity read as null'; }
    return fromSlidesDoc(doc);
  }
  return fromSlidesCSV(text);
}
function fromSlidesDoc(doc) {
  if (!doc || doc.format !== 'weavesim-slides') throw new Error('not a slip file (expected format "weavesim-slides", written by the slide-tracking app)');
  const info = { name: doc.name || '', format: 'json', model: doc.model || 'flat', camera: doc.camera || null, thickness_mm: doc.thickness_mm ?? null, thickness_correction: !!doc.thickness_correction,
    zero_frame: doc.zero_frame ?? null, zero_to: doc.zero_to ?? null, sync: doc.sync || null, frames: doc.frames ?? null, quality: doc.quality || null };
  const sets = {};
  for (const c of doc.crossings || []) {
    const s = emptySet(c.set), n = (c.slide_over || []).length;
    s.knot = knotId(c.knot); s.overSign = Math.sign(c.over_sign || 0); s.underSign = Math.sign(c.under_sign || 0); s.noise = NUM(c.noise);
    const col = (a) => Array.from({ length: n }, (_, i) => NUM(a ? a[i] : NaN));
    s.t = col(c.t); s.travel = col(c.travel); s.force = col(c.force); s.over = col(c.slide_over); s.under = col(c.slide_under);
    s.fit = col(c.fit_mm); s.angle = col(c.angle); s.frame = col(c.frame);
    s.curved = c.curved ? col(c.curved) : new Array(n).fill(doc.model && /curved/.test(doc.model) ? 1 : 0);
    if (c.check) { const ch = col(c.check); s.u1 = s.under.map((v, i) => v + ch[i] / 2); s.u2 = s.under.map((v, i) => v - ch[i] / 2); } else { s.u1 = new Array(n).fill(NaN); s.u2 = new Array(n).fill(NaN); }
    for (const k of ['curv_over', 'curv_under', 'off_flat', 'under_tapes']) if (c[k]) s[k] = col(c[k]);
    sets[c.set] = s;
  }
  return { info, sets };
}
function fromSlidesCSV(text) {
  const lines = text.split(/\r?\n/), head = lines[0].split(','), ix = Object.fromEntries(head.map((h, i) => [h, i]));
  for (const k of ['set', 'utm_time_s', 'travel_mm', 'slide_over_mm', 'slide_under_mm']) if (!(k in ix)) throw new Error(`not a slip file: no column ${k}`);
  const sets = {}; let curved = 0, rows = 0, corrected = 0;
  for (const line of lines.slice(1)) {
    if (!line) continue; const c = line.split(','), k = c[ix.set]; if (!k) continue;
    const s = sets[k] || (sets[k] = emptySet(k));
    if (s.knot == null && ix.knot != null) s.knot = knotId(c[ix.knot]);
    const isCurved = ix.model != null && /curved/.test(c[ix.model]) ? 1 : 0;
    s.t.push(num(c[ix.utm_time_s])); s.travel.push(num(c[ix.travel_mm])); s.force.push(ix.force_N != null ? num(c[ix.force_N]) : NaN);
    s.over.push(num(c[ix.slide_over_mm])); s.under.push(num(c[ix.slide_under_mm])); s.fit.push(ix.fit_mm != null ? num(c[ix.fit_mm]) : NaN);
    s.angle.push(ix.angle_deg != null ? num(c[ix.angle_deg]) : NaN); s.u1.push(ix.under_from_U1_mm != null ? num(c[ix.under_from_U1_mm]) : NaN); s.u2.push(ix.under_from_U2_mm != null ? num(c[ix.under_from_U2_mm]) : NaN);
    s.curved.push(isCurved); s.frame.push(ix.frame != null ? num(c[ix.frame]) : NaN);
    curved += isCurved; rows++; if (ix.thickness_corrected != null && c[ix.thickness_corrected] === '1') corrected++;
  }
  // a CSV does not say where its zero was taken, which camera was set, or the directions: the checks say so
  return { info: { name: '', format: 'csv', model: rows && curved > rows / 2 ? 'curved 3-D' : 'flat', camera: null, thickness_mm: null, thickness_correction: corrected > rows / 2, zero_frame: null, zero_to: null, sync: null, frames: null, quality: null }, sets };
}
/** count the slides (and the angle) from the mean of the frames before the travel starts (UTM time < 0). The tracker's own
 *  zero is kept as over0, under0: what its file read there. -> the same object */
export function zeroOnRest(slides) {
  for (const o of Object.values(slides.sets)) {
    for (const key of ['over', 'under', 'angle', 'u1', 'u2']) {
      let s = 0, n = 0; for (let i = 0; i < o.t.length; i++) if (o.t[i] < 0 && Number.isFinite(o[key][i])) { s += o[key][i]; n++; }
      const z = n ? s / n : 0; o[key + '0'] = z; o.rest = Math.max(o.rest || 0, n); o[key] = o[key].map(v => v - z);
    }
  }
  return slides;
}

// ------------------------------------------------------------------------------------------------ targets
/** mean of y over the samples of a branch whose travel lies within ±win of d; -> [mean, count] */
function sampleBranch(xs, ys, d, win) { let s = 0, n = 0; for (let i = 0; i < xs.length; i++) if (Math.abs(xs[i] - d) <= win && Number.isFinite(ys[i])) { s += ys[i]; n++; } return [n ? s / n : NaN, n]; }

/** measured force at the schedule points -> [{cycle, branch, d [mm], f [N]}] */
export function forceTargets(utm, n_steps, cycles, dmaxMM = 100, win = 0.5) {
  const tt = turningTimes(utm), groups = new Map();
  for (let i = 0; i < utm.t.length; i++) { const p = phaseOf(utm.t[i], tt); if (!p) continue; const k = `${p.cycle}|${p.branch}`; if (!groups.has(k)) groups.set(k, { x: [], y: [] }); const g = groups.get(k); g.x.push(utm.d[i]); g.y.push(utm.f[i]); }
  return schedule(dmaxMM, n_steps, cycles).map(s => { const g = groups.get(`${s.cycle}|${s.branch}`); return { ...s, f: g ? sampleBranch(g.x, g.y, s.d, win)[0] : NaN }; });
}
/** measured slides at the schedule points -> {K11: [{cycle, branch, d, over, under, angle, n, of}], …} (mm). n frames were
 *  read in the window of `of` the camera took there (of from the frame step of the file), so n / of is how well the point was seen.
 *  one: the share of those frames that were read from one under tape. curv_over, curv_under: the bending of the laths [1/m];
 *  curv_under counts the frames with both under tapes only, since with one tape the tracker holds that curvature. */
export function slideTargets(slides, utm, n_steps, cycles, dmaxMM = 100, win = 1.0) {
  const tt = turningTimes(utm), out = {};
  for (const [name, o] of Object.entries(slides.sets)) {
    const groups = new Map(); let dt = NaN;
    { const d = []; for (let i = 1; i < o.t.length; i++) { const v = o.t[i] - o.t[i - 1]; if (v > 0) d.push(v); } d.sort((a, b) => a - b); dt = d.length ? d[d.length >> 2] : NaN; }   // the frame step: lower quartile of the gaps
    for (let i = 0; i < o.t.length; i++) {
      if (!(o.t[i] >= 0) || !Number.isFinite(o.travel[i])) continue; const p = phaseOf(o.t[i], tt); if (!p) continue;
      const k = `${p.cycle}|${p.branch}`; if (!groups.has(k)) groups.set(k, { x: [], ov: [], un: [], an: [], co: [], cu: [], one: [] }); const g = groups.get(k);
      g.x.push(o.travel[i]); g.ov.push(o.over[i]); g.un.push(o.under[i]); g.an.push(o.angle[i]);
      const one = o.under_tapes && o.under_tapes[i] === 1;                // read from one under tape: the under lath's curvature is held there, not read
      g.co.push(o.curv_over ? o.curv_over[i] : NaN); g.cu.push(o.curv_under && !one ? o.curv_under[i] : NaN); g.one.push(one ? 1 : 0);
    }
    const speed = tt.length > 1 ? dmaxMM / (tt[1] - tt[0]) : NaN;
    out[name] = schedule(dmaxMM, n_steps, cycles).map(s => {
      const g = groups.get(`${s.cycle}|${s.branch}`);
      const [over, n] = g ? sampleBranch(g.x, g.ov, s.d, win) : [NaN, 0];
      const span = (Math.min(s.d + win, dmaxMM) - Math.max(s.d - win, 0)) / speed, of = Number.isFinite(dt) && Number.isFinite(span) ? Math.max(1, Math.round(span / dt)) : n;
      const m = (a) => (g ? sampleBranch(g.x, a, s.d, win)[0] : NaN);
      return { ...s, over, under: m(g && g.un), angle: m(g && g.an), curv_over: m(g && g.co), curv_under: m(g && g.cu), one: n ? m(g && g.one) : 0, n, of };
    });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ misfit
const runShape = (run) => { const n = run.d.length - 1, cycles = Math.max(...run.cycle) + 1; return { n, cycles, n_steps: n / (2 * cycles), dmaxMM: 1e3 * Math.max(...run.d) }; };

/** force misfit of a replay: RMS(sim − measured) / measured peak, over the schedule points of the cycles in fit_cycles */
export function forceMisfit(run, utm, fit_cycles = null) {
  const g = runShape(run), T = forceTargets(utm, g.n_steps, g.cycles, g.dmaxMM);
  let s = 0, k = 0, peak = 0; for (const t of T) if (Number.isFinite(t.f)) peak = Math.max(peak, Math.abs(t.f));
  T.forEach((t, i) => { if (fit_cycles && !fit_cycles.includes(t.cycle)) return; if (!Number.isFinite(t.f)) return; s += (run.f[i + 1] - t.f) ** 2; k++; });
  if (!k) return { rms: 0, rel: 0, peak: 0, n: 0, targets: T, none: true };
  return { rms: Math.sqrt(s / k), rel: Math.sqrt(s / k) / peak, peak, n: k, targets: T };
}
/** slide misfit of a replay, per knot and lath: RMS(sign · sim − measured) / the largest measured range over all knots.
 *  signs: {K11: {over: ±1, under: ±1}}: a measured slide × its sign is the model's slide along the lath's arc length.
 *  A channel with no sign takes the sign that fits best and is flagged `guessed`: the checks refuse a fit on those.
 *  weights: 'seen' weighs every point by the share of frames read there (n / of); 'quality' also counts a frame read from
 *  one under tape as half a frame; null weighs all points alike. */
export function slideMisfit(run, slides, utm, { fit_cycles = null, signs = null, names = null, weights = null } = {}) {
  const g = runShape(run), T = slideTargets(slides, utm, g.n_steps, g.cycles, g.dmaxMM);
  let range = 0; const parts = {};
  names = (names || Object.keys(run.knots)).filter(n => T[n]);
  if (!names.length) return { rms: 0, rel: 0, range: 0, parts, targets: T, none: true };
  for (const name of names) for (const key of ['over', 'under']) { let lo = Infinity, hi = -Infinity; for (const t of T[name]) if (Number.isFinite(t[key])) { lo = Math.min(lo, t[key]); hi = Math.max(hi, t[key]); } range = Math.max(range, hi - lo); }
  let S = 0, N = 0;
  for (const name of names) for (const key of ['over', 'under']) {
    const given = signs && signs[name] && signs[name][key] ? Math.sign(signs[name][key]) : 0;
    const best = { sign: 0, rms: Infinity, n: 0, ss: 0, w: 0, guessed: !given };
    for (const sign of given ? [given] : [1, -1]) {
      let s = 0, k = 0, w = 0;
      T[name].forEach((t, i) => {
        if (fit_cycles && !fit_cycles.includes(t.cycle)) return; if (!Number.isFinite(t[key])) return;
        const wi = weights === 'seen' || weights === 'quality' ? Math.min(1, t.n / Math.max(t.of, 1)) * (weights === 'quality' ? 1 - 0.5 * (t.one || 0) : 1) : 1;
        s += wi * (sign * 1e3 * run.knots[name][key][i + 1] - t[key]) ** 2; w += wi; k++;
      });
      const rms = Math.sqrt(s / Math.max(w, 1e-12)); if (rms < best.rms) { best.sign = sign; best.rms = rms; best.n = k; best.ss = s; best.w = w; }
    }
    parts[`${name}.${key}`] = best; S += best.ss; N += best.w;
  }
  return { rms: Math.sqrt(S / Math.max(N, 1e-12)), rel: Math.sqrt(S / Math.max(N, 1e-12)) / range, range, parts, targets: T };
}

/** bending misfit of a replay: how the curvature of each lath at a tracked knot changes from the state at rest, model
 *  (run.knots[*].bend_over / bend_under) against the tracker (curv_over / curv_under), in 1/m and + convex towards the camera.
 *  rel = RMS over all points / the largest measured range of change. rest: the curvature at rest itself, model and test,
 *  which compares the shape of the model with the shape that was built and is not part of the misfit. */
export function bendMisfit(run, slides, utm, { fit_cycles = null, names = null } = {}) {
  const g = runShape(run), T = slideTargets(slides, utm, g.n_steps, g.cycles, g.dmaxMM), parts = {}, rest = {};
  names = (names || Object.keys(run.knots)).filter(n => T[n] && run.knots[n] && run.knots[n].bend_over && slides.sets[n] && slides.sets[n].curv_over);
  if (!names.length) return { rms: 0, rel: 0, range: 0, parts, rest, targets: T, none: true };
  const CH = [['over', 'curv_over', 'bend_over'], ['under', 'curv_under', 'bend_under']];
  const restOf = (o, key) => { let s = 0, n = 0; for (let i = 0; i < o.t.length; i++) if (o.t[i] < 0 && Number.isFinite(o[key][i])) { s += o[key][i]; n++; } return n ? s / n : NaN; };
  let range = 0, S = 0, N = 0;
  for (const name of names) for (const [key, ck, bk] of CH) {
    const z = restOf(slides.sets[name], ck), z0 = run.knots[name][bk][0]; rest[`${name}.${key}`] = { test: z, model: z0 };
    let lo = Infinity, hi = -Infinity, s = 0, k = 0;
    T[name].forEach((t, i) => {
      if (!Number.isFinite(t[ck]) || !Number.isFinite(z)) return; const m = t[ck] - z; lo = Math.min(lo, m); hi = Math.max(hi, m);
      if (fit_cycles && !fit_cycles.includes(t.cycle)) return; const v = run.knots[name][bk][i + 1] - z0; if (!Number.isFinite(v)) return;
      s += (v - m) ** 2; k++;
    });
    if (hi > lo) range = Math.max(range, hi - lo);
    parts[`${name}.${key}`] = { rms: k ? Math.sqrt(s / k) : NaN, n: k, range: hi > lo ? hi - lo : 0 }; S += s; N += k;
  }
  if (!N || !(range > 0)) return { rms: 0, rel: 0, range, parts, rest, targets: T, none: true };
  return { rms: Math.sqrt(S / N), rel: Math.sqrt(S / N) / range, range, parts, rest, targets: T };
}

// ------------------------------------------------------------------------------------------------ for a chart
/** The measurements and one replay at the points of the test, as arrays for a chart. Index 0 is the zero state.
 *  test: {utm, slides, signs, replay: {n_steps, cycles, dmax}, rig: {knots}} · run: a replay or the part of one that is
 *  played so far (shorter arrays), or null for the measurements alone.
 *  -> {n, d [mm], cycle, branch, turns: [the index of each peak], force: {test, model} [N],
 *      knots: {K11: {knot, over: {test, model, seen}, under: …, bend_over: {test, model}, bend_under: …}}}
 *  Slides in mm, in the direction the tape reads them (the model's slide × its sign). Bending as the change from the
 *  state at rest [1/m]. seen: the share of the frames read at that point (1 at index 0). */
export function series(test, run = null) {
  const o = test.replay, ns = o.n_steps, cyc = o.cycles, dmm = 1e3 * o.dmax, S = schedule(dmm, ns, cyc), n = S.length;
  const FT = test.utm && !test.utm.none ? forceTargets(test.utm, ns, cyc, dmm) : null, ST = test.slides && test.slides.sets && FT ? slideTargets(test.slides, test.utm, ns, cyc, dmm) : {};
  const col = (f) => [0, ...Array.from({ length: n }, (_, i) => f(i))], mod = (a, k = 1) => (a ? col((i) => (i + 1 < a.length && Number.isFinite(a[i + 1]) ? k * a[i + 1] : NaN)) : null);
  const out = { n, d: [0, ...S.map(s => s.d)], cycle: [0, ...S.map(s => s.cycle)], branch: ['start', ...S.map(s => s.branch)], turns: Array.from({ length: cyc }, (_, c) => (2 * c + 1) * ns),
    force: { test: FT ? col((i) => FT[i].f) : null, model: run ? mod(run.f) : null }, knots: {} };
  const restOf = (set, key) => { if (!set || !set[key]) return NaN; let s = 0, k = 0; for (let i = 0; i < set.t.length; i++) if (set.t[i] < 0 && Number.isFinite(set[key][i])) { s += set[key][i]; k++; } return k ? s / k : NaN; };
  for (const [name, knot] of Object.entries((test.rig && test.rig.knots) || {})) {
    const T = ST[name] || null, K = run && run.knots ? run.knots[name] : null, sg = (test.signs && test.signs[name]) || {}, set = test.slides && test.slides.sets ? test.slides.sets[name] : null, e = { knot };
    for (const key of ['over', 'under']) {
      e[key] = { test: T ? col((i) => T[i][key]) : null, model: K ? mod(K[key], 1e3 * (Math.sign(sg[key] || 0) || 1)) : null, seen: T ? col((i) => Math.min(1, T[i].n / Math.max(T[i].of, 1))) : null };
      const ck = 'curv_' + key, bk = 'bend_' + key, z = restOf(set, ck), b = K ? K[bk] : null;
      e[bk] = { test: T && Number.isFinite(z) ? col((i) => T[i][ck] - z) : null, model: b ? mod(b.map(v => v - b[0])) : null };
      if (e[bk].model) e[bk].model[0] = 0;
    }
    out.knots[name] = e;
  }
  return out;
}
