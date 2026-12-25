#!/usr/bin/env node
// Checks of Move pair (workspaces/model-move.js) without a browser:   node tools/test_move_pair.mjs [surface] [k]
// Without arguments: six closed surfaces and four with a rim, each in a process of its own, about a minute. Goose and treeBig at
// their default edge a have to say no: a thin part has too few sites round it for a lattice of one sheet.
// The edge is k times the default one. The lattice is grown on the CPU for 1500 steps and frozen as the app does it.
import fs from 'node:fs'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { parseLSHC, Carrier } from '../model/js/carrier.js';
import { globalPipeline } from '../model/js/global_pipeline.js';
import { CpuSolver } from '../model/js/solver_cpu.js';
import { extractLattice, chargeSummary } from '../model/js/lattice.js';
import { initWasm } from '../model/js/pcg_wasm.js';
import { freeze, relax, movable, reset } from '../model/js/smooth.js';
import { snapshot, restore, derive } from '../model/js/latedit.js';
import { buildWeave, orientConsistent } from '../assemble/js/weave.js';
import { Search, mesh, shifted, measure, winding, pack, packCarrier, shown, takeOver } from '../workspaces/model-move.js';

const [,, name, k = '1'] = process.argv, me = fileURLToPath(import.meta.url), ex = new URL('../examples/', import.meta.url);
if (!name) {
  const run = (s) => new Promise((done) => { const p = spawn(process.execPath, [me, ...s.split(' ')], { stdio: ['ignore', 'pipe', 'inherit'] }); let t = ''; p.stdout.on('data', (d) => { t += d; }); p.on('close', (code) => { process.stdout.write(t); done(code); }); });
  process.exit((await Promise.all(['genus1_torus', 'genus2', 'snowmen', 'Duck(Bob)', 'Goose', 'Goose 0.8', 'Bunny', 'treeBig', 'treeBig 0.8', 'tree', 'HalfTube', 'saddle1'].map(run))).some((c) => c) ? 1 : 0);
}
await initWasm(); let fail = 0; const ok = (what, cond) => { if (!cond) fail++; console.log(`${cond ? '✓' : '✗'} ${name} · ${what}`); };
const m = JSON.parse(fs.readFileSync(new URL('examples.json', ex))).surfaces.find((x) => x.name === name), b = fs.readFileSync(new URL(m.file, ex));
const c = new Carrier(parseLSHC(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))), a = Math.min(14 * c.h, Math.max(6 * c.h, m.a_default || c.bbox / 13)) * +k;
const U = globalPipeline(c, null, { q0: 4 * Math.PI / (Math.sqrt(3) * a), a, mode: 'uniform', mbo: { core: 0.5, iters: 20 } }), sol = new CpuSolver(c, { a, cgIters: Math.max(8, Math.min(40, Math.round(12 * (a / c.h / 9) ** 2))), snapEvery: 1e9 }); sol.setInitial(U.u0); sol.step(1500);
const L = extractLattice(c, sol.u, a), F = freeze(c, sol.u, L, a), o = { sweeps: 20, mu: 0.3, holdRim: false, holdSing: false }, smooth = () => { reset(F); relax(c, F, { sweeps: o.sweeps, mu: o.mu, move: movable(F, { holdRim: o.holdRim, holdSingular: o.holdSing }) }); };
smooth();

/** the two numbers from the weave Assemble makes of the lattice: another program, written before this one */
function fromWeave(P, T) {
  T = Int32Array.from(T); orientConsistent(T); const w = buildWeave(Float64Array.from(P), T), at = (A, e) => [A[3 * e], A[3 * e + 1], A[3 * e + 2]], dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2], unit = (u) => { const l = Math.hypot(...u) || 1; return u.map((x) => x / l); }, own = w.edges.map(() => []), tw = [];
  w.strands.forEach((s, i) => { const K = s.knots.length; s.knots.forEach((e) => own[e].push(i)); for (let j = 0; j < (s.closed ? K : K - 1); j++) { const e = s.knots[j], f = s.knots[(j + 1) % K], p = at(w.edgeMid, e), q = at(w.edgeMid, f), t = unit(q.map((x, d) => x - p[d])), flat = (n) => unit(n.map((x, d) => x - dot(n, t) * t[d])), u = flat(at(w.edgeNrm, e)), v = flat(at(w.edgeNrm, f)), z = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; tw.push(Math.abs(Math.atan2(dot(z, t), dot(u, v))) * 180 / Math.PI); } });
  tw.sort((x, y) => x - y); const two = own.filter((x) => x.length === 2); return { twist: tw[Math.min(tw.length - 1, Math.floor(0.95 * tw.length))], winding: 100 * two.filter((x) => x[0] === x[1]).length / two.length };
}
const same = (x, y) => Math.abs(x.twist - y.twist) < 1e-6 && Math.abs(x.winding - y.winding) < 1e-6, sing = () => { let q = 0; for (let i = 0; i < F.peaks.length; i++) if (F.interior[i] && F.valence[i] !== 6) q++; return q; }, open = F.interior.reduce((s, x) => s + (x ? 0 : 1), 0), charge = () => { let q = 0; for (let i = 0; i < F.peaks.length; i++) if (F.interior[i]) q += 6 - F.valence[i]; return q; };
const t0 = performance.now(), S = new Search(packCarrier(c), pack(F), o); let first = 0, t2 = 0; while (S.step()) { if (!first && S.suggested.length) first = performance.now() - t0; if (!t2 && S.phase > 2) t2 = performance.now() - t0; } const t1 = performance.now() - t0, one = S.M ? S.ones() : [];
if (!S.now) { const many = new Map(); for (let h = 0; h < F.tris.length; h++) { const i = F.tris[h], j = F.tris[h % 3 === 2 ? h - 2 : h + 1], k = Math.min(i, j) + '-' + Math.max(i, j); many.set(k, (many.get(k) || 0) + 1); } ok(`${F.peaks.length} sites: ${S.why}, and so no moves (${[...many.values()].filter((x) => x > 2).length} edges with more than two triangles)`, S.why === 'thin' && [...many.values()].some((x) => x > 2) && S.done && !S.hand(0).size); process.exit(fail ? 1 : 0); }
console.log(`  ${name}: ${F.peaks.length} sites (${open} at the rim), ${sing()} singular · ${S.all.length} moves of a pair in ${t2.toFixed(0)} ms, the first suggestion after ${first.toFixed(0)}, ${one.length} of one site alone, all done after ${t1.toFixed(0)} · twist ${S.now.twist.toFixed(1)}°, winding ${S.now.winding.toFixed(0)} % → ${S.suggested.map((x) => `${x.r.twist.toFixed(1)}° ${x.r.winding.toFixed(0)} % (${x.mv.m}${x.mv.one ? ', one, +' + x.mv.sing : ''})`).join(' · ') || 'none'}`);
ok('twist and winding are those of the weave', same(S.now, fromWeave(F.P, F.tris)));
let bad = 0, wrong = 0; for (const mv of S.all) { const Q = shifted(S.M, mv), N = Q && mesh(Q.T, F.peaks.length); if (!N || N.edges !== S.M.edges) { bad++; continue; } if (Math.abs(winding(N).winding - mv.winding) > 1e-9) wrong++; let n0 = 0, n1 = 0; for (let i = 0; i < N.n; i++) { if (N.rim[i] !== S.M.rim[i]) bad++; if (N.rim[i]) continue; n0 += S.M.val[i] !== 6; n1 += N.val[i] !== 6; } if (n1 > n0) bad++; }
ok(`every one of the ${S.all.length} moves leaves a whole lattice with no more singular sites`, bad === 0); ok('and the winding it says', wrong === 0);
bad = 0; wrong = 0; for (const mv of one) {                          // one site alone: it steps on, and what comes with it is what the card says
  const Q = shifted(S.M, mv), N = Q && mesh(Q.T, F.peaks.length); if (!N || N.edges !== S.M.edges) { bad++; continue; } if (Math.abs(winding(N).winding - mv.winding) > 1e-9) wrong++;
  const will = new Map([[mv.from[0], 6], [mv.to[0], S.M.val[mv.from[0]]], ...mv.born]); let n = 0; for (let i = 0; i < N.n; i++) { if (N.rim[i] !== S.M.rim[i]) bad++; if (N.rim[i]) continue; n += (N.val[i] !== 6) - (S.M.val[i] !== 6); if (N.val[i] !== (will.get(i) ?? S.M.val[i])) bad++; } if (n !== mv.sing) bad++;
}
ok(`every one of the ${one.length} moves of one site alone leaves a whole lattice, the site one step on and the new 5 and 7 where it says`, bad === 0); ok('and the winding it says', wrong === 0);
ok('pairs come first, and a site alone beats each of them in one number', S.suggested.every((x, i, L) => !x.mv.one || L.slice(i).every((y) => y.mv.one)) && S.suggested.filter((x) => x.mv.one).every((x) => S.suggested.every((y) => y.mv.one || shown(y.r).twist > shown(x.r).twist || shown(y.r).winding > shown(x.r).winding)));
const y = shown(S.now); ok('no suggestion shows a number going up', S.suggested.every((x) => shown(x.r).twist <= y.twist && shown(x.r).winding <= y.winding && (shown(x.r).twist < y.twist || shown(x.r).winding < y.winding)));
const s0 = sing(), q0 = charge();
for (const x of S.suggested) {                                       // accepted as in the app: taken over inside an edit, smoothed again, then undone
  const snap = snapshot(F), P = Float64Array.from(F.P); takeOver(F, x.r.take); smooth(); const w = fromWeave(F.P, F.tris), fine = same(w, x.r) && (x.mv.one ? sing() === s0 + x.mv.sing : sing() <= s0) && charge() === (open && x.mv.one && !x.mv.sing ? charge() : q0); restore(F, snap); smooth();
  ok(`accepted (${x.mv.m} edges${x.mv.one ? ', one site alone' : ''}), the lattice has the numbers shown`, fine); if (!F.P.every((v, i) => v === P[i])) ok('undone, it is where it was', false);
}
const at = [...S.M.val.keys()].find((i) => S.M.val[i] !== 6 && !S.M.rim[i] && S.hand(i).size); if (at !== undefined) { const H = S.hand(at), to = [...H.keys()][0], R = S.rows(at, to), back = S.rows(to, at); ok(`by hand: site ${at} can step with ${H.size} others, and the same rows show from the other end`, R.length === back.length); }
const s1 = [...S.M.val.keys()].find((i) => (S.M.val[i] === 5 || S.M.val[i] === 7) && !S.M.rim[i] && S.steps(i).length); if (s1 !== undefined) { const t = performance.now(), to = S.steps(s1), R = to.map((i) => S.rows(s1, i)), ms = (performance.now() - t) / to.length; ok(`by hand: site ${s1} can go alone on to ${to.length} sites beside it, ${R.map((x) => x.length).join(', ')} rows, ${ms.toFixed(0)} ms each`, R.every((L) => L.length <= 6 && L.every((x) => x.mv.one && x.mv.from[0] === s1)) && R.some((L) => L.length)); }
let n = 0, before = S.now; for (; n < 5; n++) { const Q = new Search(packCarrier(c), pack(F), o, S.now); while (Q.step()); const x = Q.suggested[0]; if (!x || x.mv.one) break; takeOver(F, x.r.take); smooth(); before = x.r; }
const e = measure(F.P, F.nrm, F.tris); console.log(`  ${name}: ${n} pairs one after the other → twist ${e.twist.toFixed(1)}°, winding ${winding(mesh(F.tris, F.peaks.length)).winding.toFixed(0)} %, ${sing()} singular, edges ± ${e.cv.toFixed(1)} % (was ${S.now.cv.toFixed(1)}), ${e.min.toFixed(2)} to ${e.max.toFixed(2)} of the mean, ${e.folded} folded (was ${S.now.folded})`);
ok('several in a row leave the edges as even as one may', e.folded <= S.now.folded && e.cv <= S.now.cv + 1 + 1e-9);
process.exit(fail ? 1 : 0);
