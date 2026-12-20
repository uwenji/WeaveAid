#!/usr/bin/env node
// Checks of shared/testfit/ without a browser:   node tools/test_testfit.mjs [test folder]
// With a test folder (case.json and data/) it also replays that test for a few short steps and checks the sheet's
// over-lath check both ways, and runs the workflow's checks on it. About 40 seconds with the folder of PET-G S26, 1 second
// without. With --workflow after the folder it also runs a fit of one generation through the workflow (4 minutes more).
import fs from 'node:fs'; import path from 'node:path';
import * as TF from '../shared/testfit/index.js';
import { cmaes, Rng } from '../simulate/js/calibrate.js';
import { loadTest } from './testfit.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) pass++; else fail++; console.log(`${cond ? '✓' : '✗'} ${name}${extra ? ' · ' + extra : ''}`); };
const { data, fit, checks } = TF;

// ---- the search: the same as calibrate.js, and it goes on from a saved state
const rosen = (x) => { let s = 0; for (let i = 0; i + 1 < x.length; i++) s += 100 * (x[i + 1] - x[i] ** 2) ** 2 + (1 - x[i]) ** 2; return s; };
{
  const x0 = [0.2, 0.7, 0.4, 0.6], lam = 8, gens = 25;
  const ref = await cmaes({ async prefetch() {}, async value(x) { return rosen(x); } }, Float64Array.from(x0), 0.25, { lambda: lam, maxEval: gens * lam, rng: new Rng(3), tolX: 0, tolFun: 0 });
  const c = new fit.Cma(x0, 0.25, { lambda: lam, seed: 3 });
  for (let g = 0; g < gens; g++) c.tell(c.ask().map(rosen));
  ok('CMA-ES gives the same best value as calibrate.js cmaes()', Math.abs(c.best.f - ref.fun) < 1e-12, `${c.best.f.toExponential(6)} against ${ref.fun.toExponential(6)}`);
  let d = new fit.Cma(x0, 0.25, { lambda: lam, seed: 3 });
  for (let g = 0; g < 9; g++) d.tell(d.ask().map(rosen));
  d.ask();                                                             // stopped in the middle of a generation
  d = fit.Cma.fromJSON(JSON.parse(JSON.stringify(d.toJSON())));
  for (let g = 9; g < gens; g++) d.tell(d.ask().map(rosen));
  ok('a search saved as JSON and read again goes on to the same result', d.best.f === c.best.f && d.sigma === c.sigma);
}
// ---- which values a test holds: against the replay's noise
{
  const sens = { a: { minus20: 0.06, plus25: 0.01 }, b: { minus20: 0.03, plus25: 0.01 }, c: { minus20: 0.01, plus25: 0.0 } };
  const q = fit.heldClasses(sens, 0), n = fit.heldClasses(sens, 0.02);
  ok('held values: firmly from 0.05, moderately from 0.02, and both rise with the noise', q.held.a === 'firmly' && q.held.b === 'moderately' && q.held.c === 'not held' && n.held.a === 'moderately' && n.held.b === 'not held' && n.thresholds.firmly === 0.08);
}
// ---- one stage: box, noise stop, resume
{
  const box = { mu: [0.1, 1.2], stiffness: [0.5, 1.8] }, truth = { mu: 0.42, stiffness: 1.21 };
  const J = (v) => Math.abs(v.mu - truth.mu) + Math.abs(Math.log(v.stiffness / truth.stiffness));
  let calls = 0; const evaluate = async (list) => { calls += list.length; return list.map(v => ({ force: { rel: J(v) }, slide: { rel: 0 } })); };
  const states = [];
  const a = await fit.fitStage({ box, start: { mu: 0.3, stiffness: 1.0 }, evaluate, generations: 30, lambda: 6, onGeneration: (S) => { states.push(JSON.stringify(S)); } });
  ok('a stage finds the values of a known set', Math.abs(a.fitted.mu - truth.mu) < 0.01 && Math.abs(a.fitted.stiffness - truth.stiffness) < 0.02, JSON.stringify(Object.fromEntries(Object.entries(a.fitted).map(([k, v]) => [k, +v.toFixed(3)]))));
  ok('one replay for the start and one generation at a time', calls === 1 + 30 * 6 && states.length === 31);
  const b = await fit.fitStage({ box, start: { mu: 0.3, stiffness: 1.0 }, evaluate, generations: 30, lambda: 6, state: JSON.parse(states[12]) });
  ok('gone on from generation 12, it ends where the unbroken fit ended', b.J === a.J && b.evaluations === a.evaluations);
  const c = await fit.fitStage({ box, start: { mu: 0.3, stiffness: 1.0 }, evaluate, generations: 30, lambda: 6, noise: 0.05, patience: 2 });
  ok('it stops when two generations gain less than the noise', c.generations < 30 && /less than the replay's noise/.test(c.message), `${c.generations} generations: ${c.message}`);
  const h = await fit.heldCheck({ values: { ...a.fitted, strength: 230000 }, evaluate });
  ok('the held check tells a value the test holds from one it does not', h.held.mu !== 'not held' && h.held.stiffness !== 'not held' && h.held.strength === 'not held', JSON.stringify(h.held));
}
// ---- the files
{
  const rows = ['Load (N);Time (s);Displacement (mm);Stress (MPa);Strain (%)'];
  for (let i = 0; i <= 800; i++) { const t = i * 0.5, ph = (t % 200) / 100, d = t >= 400 ? 0 : (ph <= 1 ? 50 * ph : 50 * (2 - ph)); rows.push(`${(0.6 * d - (t > 100 ? 2 : 0)).toFixed(3).replace('.', ',')};${t.toFixed(2).replace('.', ',')};${d.toFixed(3).replace('.', ',')};0;0`); }
  const u = data.parseUTM(rows.join('\n')), s = data.utmSummary(u);
  ok('UTM file: decimal commas, cycles and turns', s.cycles === 2 && Math.abs(s.dmax - 50) < 1e-9 && Math.abs(s.turns[1] - 100) < 1 && Math.abs(s.speed - 0.5) < 0.01, `${s.cycles} cycles to ${s.dmax} mm at ${s.speed.toFixed(2)} mm/s`);
  const T = data.forceTargets(u, 5, 2, 50);
  ok('force at the schedule points', T.length === 20 && Math.abs(T[4].f - 30) < 0.5 && T[9].branch === 'unload');
  const mk = (sign) => ({ format: 'weavesim-slides', version: 1, name: 't', model: 'curved 3-D', camera: { K: [[1]] }, thickness_mm: { '*': 3 }, zero_frame: 0, zero_to: 9, frames: 400, has_utm: true,
    crossings: [{ set: 'K11', knot: 'c75', over_sign: sign, under_sign: -1, frame: Array.from({ length: 410 }, (_, i) => i), t: Array.from({ length: 410 }, (_, i) => i - 10), travel: Array.from({ length: 410 }, (_, i) => { const t = i - 10; if (t < 0) return 0; const ph = (t % 200) / 100; return ph <= 1 ? 50 * ph : 50 * (2 - ph); }), force: [], slide_over: Array.from({ length: 410 }, (_, i) => 0.3 + 0.02 * Math.max(0, i - 10)), slide_under: Array.from({ length: 410 }, () => 0) }] });
  const sl = data.zeroOnRest(data.parseSlides(JSON.stringify(mk(1))));
  ok('slip file: knot number, directions, zero on the frames at rest', sl.sets.K11.knot === 75 && sl.sets.K11.overSign === 1 && Math.abs(sl.sets.K11.over[10]) < 1e-9 && Math.abs(sl.sets.K11.over0 - 0.3) < 1e-9);
  const test = (signs, doc = mk(1), extra = {}) => ({ rig: { knots: { K11: 75 }, laths: {} }, utm: u, slides: data.zeroOnRest(data.parseSlides(doc)), signs, replay: { probe: 'rope', pretension: 2 }, ...extra });
  // for a chart: the UTM record thinned, and the measurements at the points of the test
  const thin = data.thinUTM(rows.join('\n'), 10).split('\n');
  ok('UTM record thinned for a chart: its head and every tenth row', thin[0] === rows[0] && thin.length === 82 && thin[1] === rows[1] && thin[2] === rows[11] && data.utmSummary(data.parseUTM(thin.join('\n'))).cycles === 2);
  {
    const t = test({ K11: { over: 1, under: -1 } }, mk(1), { replay: { probe: 'rope', pretension: 2, n_steps: 5, cycles: 2, dmax: 0.05 } }), se = TF.series(t);
    ok('series for a chart: the test at every point, index 0 the state at rest', se.n === 20 && se.d.length === 21 && se.d[5] === 50 && se.turns.join() === '5,15' && se.force.test.length === 21 && Math.abs(se.force.test[5] - T[4].f) < 1e-12 && se.force.model === null && se.knots.K11.knot === 75 && se.knots.K11.over.test[0] === 0 && se.knots.K11.over.test.slice(1).every(Number.isFinite) && se.knots.K11.over.model === null);
    const run = { d: [0, 0.01, 0.02], f: [0, 5, 9], knots: { K11: { over: [0, 0.001, 0.002], under: [0, 0.0005, 0.001], bend_over: [2, 2.5, 3], bend_under: [1, 1, 1] } } }, sp = TF.series(t, run);
    ok('series of a test that is played half way: the model in mm, in the direction of the tape, and nothing after its last point', sp.force.model[2] === 9 && Number.isNaN(sp.force.model[3]) && Math.abs(sp.knots.K11.over.model[2] - 2) < 1e-12 && Math.abs(sp.knots.K11.under.model[2] + 1) < 1e-12 && Number.isNaN(sp.knots.K11.over.model[3]) && sp.knots.K11.bend_over.model[0] === 0 && Math.abs(sp.knots.K11.bend_over.model[2] - 1) < 1e-12);
  }
  const c1 = checks.dataChecks(test({ K11: { over: 1, under: -1 } }));
  ok('the checks pass a complete file', checks.verdict(c1).ok && c1.find(c => c.id === 'utm_zero').state === 'ok' && c1.find(c => c.id === 'slip_zero').state === 'ok', checks.verdict(c1).warns.join(' '));
  const c2 = checks.dataChecks(test({ K11: { over: 0, under: 0 } }, mk(0)));
  ok('a slide with no direction stops a fit', !checks.verdict(c2).ok && c2.find(c => c.id === 'slip_direction').state === 'fail');
  const c3 = checks.dataChecks(test({ K11: { over: 1, under: -1 } }, mk(1), { replay: { probe: 'rope', pretension: 0 } }));
  ok('a record zeroed under load stops a fit until the pre-load is on the sheet', c3.find(c => c.id === 'utm_zero').state === 'fail');
  const late = mk(1); late.zero_to = 300;
  ok('a zero that runs into the test is flagged', checks.dataChecks(test({ K11: { over: 1, under: -1 } }, late)).find(c => c.id === 'slip_zero').state === 'warn');
  const flat = mk(1); flat.model = 'flat'; flat.camera = null;
  ok('a flat export is flagged', checks.dataChecks(test({ K11: { over: 1, under: -1 } }, flat)).find(c => c.id === 'slip_model').state === 'warn');
  // the bending of the laths and the one-tape flag
  const bent = mk(1), trav = bent.crossings[0].travel;
  bent.crossings[0].curv_over = trav.map(d => 3 + 0.04 * d); bent.crossings[0].curv_under = trav.map(d => -1 - 0.02 * d); bent.crossings[0].under_tapes = trav.map(d => (d > 40 ? 1 : 2));
  const sb = data.zeroOnRest(data.parseSlides(JSON.stringify(bent))), Tb = data.slideTargets(sb, u, 5, 2, 50);
  ok('slip file: bending of both laths and the one-tape flag at the fit points', Math.abs(Tb.K11[4].curv_over - 5) < 0.05 && Math.abs(Tb.K11[1].curv_under + 1.4) < 0.05 && Tb.K11[4].one > 0.9 && Tb.K11[0].one === 0);
  const sched = data.schedule(0.05, 5, 2), runOf = (off, gain) => ({ d: [0, ...sched.map(q => q.d)], cycle: [0, ...sched.map(q => q.cycle)], f: [0, ...sched.map(() => 0)],
    knots: { K11: { over: [0, ...sched.map(() => 0)], under: [0, ...sched.map(() => 0)], bend_over: [3 + off, ...sched.map(q => 3 + off + gain * 0.04 * 1e3 * q.d)], bend_under: [-1, ...sched.map(q => -1 - 0.02 * 1e3 * q.d)] } } });
  const b0 = data.bendMisfit(runOf(0, 1), sb, u), b1 = data.bendMisfit(runOf(2, 1), sb, u), b2 = data.bendMisfit(runOf(0, 0), sb, u);
  ok('bending misfit: none when the model bends as the tapes, whatever the bending at rest', b0.rel < 0.02 && b1.rel < 0.02 && Math.abs(b1.rest['K11.over'].model - 5) < 1e-9 && Math.abs(b1.rest['K11.over'].test - 3) < 0.01, `${b0.rel.toFixed(3)}, ${b1.rel.toFixed(3)}`);
  ok('bending misfit: a lath that does not bend with the load shows', b2.rel > 0.3 && b2.parts['K11.over'].rms > 1 && b2.parts['K11.under'].rms < 0.05, `${b2.rel.toFixed(2)}`);
  const rr = { force: { rel: 0.1 }, slide: { rel: 0.2 }, bend: { rel: 0.4 } };
  ok('objective: force + slides, and the bending only when it has a weight', Math.abs(fit.objective(rr, 0.5) - 0.2) < 1e-12 && Math.abs(fit.objective(rr, { slide: 0.5, bend: 0.25 }) - 0.3) < 1e-12 && Math.abs(fit.objective(rr, { slide: 0.5 }) - 0.2) < 1e-12);
  const cb = checks.dataChecks(test({ K11: { over: 1, under: -1 } }, bent));
  ok('the checks name the frames read from one tape and the bending in the file', cb.find(c => c.id === 'slip_one') && cb.find(c => c.id === 'slip_bend').state === 'ok' && c1.find(c => c.id === 'slip_bend').state === 'unknown');
}
// ---- a real test folder
const folder = process.argv[2];
if (folder) {
  process.env.REPLAY_JSON = JSON.stringify({ cycles: 1, n_steps: 2, step_iter: 600, extra_iter: 0 });
  const test = loadTest(folder), sets = Object.keys(test.rig.knots);
  const m = checks.modelChecks(test, test.model.topo);
  ok(`${test.name}: the over-lath check reads the sheet`, m.length === 1 && m[0].state !== 'unknown', `${m[0].state}: ${m[0].value}`);
  const flipped = TF.prepare({ sheet: { ...test.sheet, weave_phase: (test.sheet.weave_phase ? 0 : 1) }, scene: test.sceneJSON, mesh: new Uint8Array(fs.readFileSync(path.join(test.dir, 'data', test.sheet.mesh))), utm: null, slides: null });
  const m2 = checks.modelChecks(flipped, flipped.model.topo);
  ok('with the weave the other way up the check turns over', m2[0].state !== m[0].state && [m[0].state, m2[0].state].includes('fail'), `${m2[0].state}`);
  const r = TF.evaluate(test, test.rigValues), n = r.run.d.length - 1;
  ok('a short replay runs: relaxed, a force at every step, slides at every tracked knot', r.run.relax.converged && n === 4 && r.run.f.every(Number.isFinite) && sets.every(s => r.run.knots[s].over.length === n + 1), `${r.run.seconds.toFixed(0)} s, force at the turn ${r.run.f[2].toFixed(1)} N`);
  ok('the replay gives the bending of both laths at every tracked knot', sets.every(k => r.run.knots[k].bend_over.length === n + 1 && r.run.knots[k].bend_over.every(Number.isFinite) && r.run.knots[k].bend_under.every(Number.isFinite) && Math.abs(r.run.knots[k].bend_over[0]) < 20), sets.map(k => `${k} ${r.run.knots[k].bend_over[0].toFixed(1)} / ${r.run.knots[k].bend_under[0].toFixed(1)}`).join(', '));
  const rk = TF.evaluate(test, test.rigValues, { keep: [2] });
  ok('a kept state has the positions of all nodes', rk.run.states && rk.run.states.length === 1 && rk.run.states[0].step === 2 && rk.run.states[0].X.length % 3 === 0 && rk.run.f[2] === r.run.f[2]);
  if (test.replay.probe === 'rope') {
    // the same test put on a solver that stands by itself, as the Simulate workspace has one, and played through the solver's step
    const live = await import('../shared/testfit/live.js'), R = TF.replay, sc = R.deepClone(test.model.sc); R.applyValues(sc, test.rigValues);
    const sv = new R.CpuSolver(sc, test.model.topo); sv.run(60000);
    const T = await live.arm(sv, sc, test.model.topo, test.rig, test.replay);
    let guard = 0; while (T.state !== 'played' && guard++ < 1e6) sv.step(10);
    ok('the test played on a standing solver gives the forces of the replay', T.points.length === n + 1 && T.points.every((p, i) => Math.abs(p.f - r.run.f[i]) < 1e-9), `largest difference ${Math.max(...T.points.map((p, i) => Math.abs(p.f - r.run.f[i]))).toExponential(1)} N over ${T.points.length} points`);
    ok('and the slides and the bending at the tracked knots', sets.every(k => ['over', 'under', 'bend_over', 'bend_under'].every(q => T.run.knots[k][q].length === n + 1 && T.run.knots[k][q].every((v, i) => Math.abs(v - r.run.knots[k][q][i]) < 1e-9))) && T.run.f.every((v, i) => Math.abs(v - r.run.f[i]) < 1e-9));
    const f1 = sv.st.iteration; T.stop(); sv.step(10);
    ok('taking the test off gives the solver its own step back', sv.st.iteration === f1 + 10 && T.state === 'off');
  }
  {
    // Ji, 19 Dec: a swivel probe knot (no slide, free to turn), a sheet that leaves out what the files say, the report
    const raw = JSON.parse(fs.readFileSync(test.sheetFile, 'utf8')), files = { scene: test.sceneJSON, mesh: new Uint8Array(fs.readFileSync(path.join(test.dir, 'data', test.sheet.mesh))), utm: raw.utm ? fs.readFileSync(path.join(test.dir, 'data', raw.utm), 'utf8') : null, slides: raw.slides ? fs.readFileSync(path.join(test.dir, 'data', raw.slides), 'utf8') : null };
    const full = TF.prepare({ ...files, sheet: raw }), { knots: _k, signs: _s, replay: { dmax: _d, cycles: _c, ...restReplay } = {}, ...restSheet } = raw, short = TF.prepare({ ...files, sheet: { ...restSheet, replay: restReplay } });
    const same = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
    if (files.slides && files.utm) ok('a sheet without the tracked knots, the travel and the cycles takes them from the slip file and the record', same(short.rig.knots, full.rig.knots) && Math.abs(short.replay.dmax - full.replay.dmax) < 1e-9 && short.replay.cycles === full.replay.cycles, `${Object.entries(short.rig.knots).map(([k, e]) => `${k} c${e}`).join(', ')} · ${short.replay.cycles} × ${1e3 * short.replay.dmax} mm`);
    const sw = TF.prepare({ ...files, sheet: { ...test.sheet, probe: { ...test.sheet.probe, fasten: true, clamp: false } } });
    const rs = TF.evaluate(sw, sw.rigValues);
    ok('a swivel probe knot: no forced rotational friction, the replay runs, and it is not the fixed replay', sw.replay.probe_rot === 'free' && !('rot_friction' in sw.rigValues) && rs.run.relax.converged && rs.run.f.every(Number.isFinite) && rs.run.f.some((v, i) => Math.abs(v - r.run.f[i]) > 1e-6), `force at the turn ${rs.run.f[2].toFixed(2)} N, fixed ${r.run.f[2].toFixed(2)} N`);
    if (sw.replay.probe === 'rope') {
      const live = await import('../shared/testfit/live.js'), R = TF.replay, sc = R.deepClone(sw.model.sc); R.applyValues(sc, sw.rigValues);
      const sv = new R.CpuSolver(sc, sw.model.topo); sv.run(60000);
      const T = await live.arm(sv, sc, sw.model.topo, sw.rig, sw.replay);
      let guard = 0; while (T.state !== 'played' && guard++ < 1e6) sv.step(10);
      ok('the swivel test played on a standing solver gives the forces of its replay, and keeps the states at rest, at the turn and at the end', T.points.every((p, i) => Math.abs(p.f - rs.run.f[i]) < 1e-9) && T.states.map(x => x.tag).join() === 'rest,peak1,end' && T.states.every(x => x.X.length === sv.st.X.length), `largest difference ${Math.max(...T.points.map((p, i) => Math.abs(p.f - rs.run.f[i]))).toExponential(1)} N`);
      const it = sv.st.iteration; T.stop(); sv.step(10);
      ok('taking the swivel test off gives the solver its own step back', T.state === 'off' && sv.st.iteration === it + 10);
    }
    const { reportPage } = await import('../shared/testfit/report.js');
    const page = reportPage(test, { base: r, noise: 0.01, made: '2026-12-19' }), page2 = reportPage(test, { base: r, fit: rs, twice: r, best: { ...test.rigValues, mu: 0.3 }, box: ['mu'], held: { mu: 'not held' }, sens: { mu: { minus20: 0.001, plus25: 0.002 } }, log: [{ gen: 0, values: { mu: 0.3 }, J: 0.3, force_rel: 0.1, slide_rel: 0.2, bend_rel: 0.3 }, { gen: 1, values: { mu: 0.31 }, J: 0.29, force_rel: 0.1, slide_rel: 0.2, bend_rel: 0.3 }], noise: 0.01, noiseAt: 0.02 });
    const heads = (h) => [...h.matchAll(/<h2>(\d) ([^<]+)<\/h2>/g)].map(x => x[2]);
    ok('the report: one page, force first and "What the graphs say" last, nothing that points at a server', page.startsWith('<!doctype html>') && heads(page)[0] === 'Force at the probe knot' && heads(page).at(-1) === 'What the graphs say' && heads(page).length <= 6 && !/localhost|http:\/\/1/.test(page) && heads(page2).includes('The values') && /held/.test(page2), `${heads(page).length} sections, ${Math.round(page.length / 1024)} kB; with a fit ${heads(page2).length} sections`);
  }
  const r2 = TF.evaluate(test, test.rigValues);
  ok('the same replay twice gives the same numbers', r.run.f.every((v, i) => v === r2.run.f[i]));
  const rc = checks.replayChecks(test, r.run, r2.run, (run) => TF.objectiveOf(test, TF.misfits(test, run)));
  ok('the replay checks give a list', rc.some(c => c.id === 'at_rest') && rc.some(c => c.id === 'noise'), rc.map(c => `${c.id} ${c.state}`).join(', '));
  // the workflow, with the replays in this process: the checks, then (asked to go on whatever they say) a search of one
  // generation, the held values and the documents. This is what tools/testfit.mjs and the Test panel both call
  const WF = await import('../shared/testfit/workflow.js'), seen = [], tags = [];
  const evalBatch = async (jobs) => jobs.map((j) => { tags.push(j.tag || '-'); return TF.evaluate(test, j.values, j.opts || {}); });
  const c = await WF.run(test, { evalBatch, upto: 'checks', on: (e) => { seen.push(e); } });
  ok('workflow · checks: two replays, the list with those that need a replay, the noise', tags.join() === 'base,base_twice' && seen.join() === 'baseline,checks' && c.list.some(k => k.id === 'noise') && c.noise >= 0 && c.base.run.f.every((v, i) => v === r.run.f[i]), `noise ${c.noise.toFixed(4)}, ${c.ok ? 'passed' : 'failed: ' + c.why.join(', ')}`);
  if (process.argv.includes('--workflow')) {
    seen.length = 0; tags.length = 0; let saved = null;
    const f = await WF.run(test, { evalBatch, upto: 'fit', force: true, have: c.baseline, over: { generations: 1, lambda: 4 }, on: (e, d) => { seen.push(e); if (e === 'generation') saved = JSON.parse(JSON.stringify(d.state)); } });
    const nv = Object.keys(WF.plan(test).box).length, one = (t) => tags.filter(x => x === t).length === 1;
    ok('workflow · fit: one generation, the held values against the replay\'s noise, the values file', f.ok && [...new Set(seen)].join() === 'baseline,checks,generation,stopped,held,done' && one('final') && one('final_twice') && !tags.includes('base')
      && f.docs.calibration.format === 'weave-calibration' && Object.keys(f.H.held).length >= nv && f.H.noise_at_set >= 0 && f.H.thresholds.moderately >= 2 * Math.max(c.noise, f.H.noise_at_set) - 1e-12 && saved && saved.log.length >= 4, `${tags.length} replays, objective ${TF.objectiveOf(test, f.H.base).toFixed(4)}`);
    tags.length = 0; seen.length = 0;
    const g = await WF.run(test, { evalBatch, upto: 'fit', force: true, have: c.baseline, res: f.res, over: { generations: 1, lambda: 4 }, on: (e) => { seen.push(e); } });
    ok('workflow · a search that had stopped is not run again: only the held values are replayed', g.ok && !seen.includes('generation') && !seen.includes('stopped') && one('final') && JSON.stringify(g.docs.calibration.values) === JSON.stringify(f.docs.calibration.values), `${tags.length} replays`);
  }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
