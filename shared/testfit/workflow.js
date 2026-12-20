// Test fit · the workflow from a test to a set of values, step by step. The command-line tool (tools/testfit.mjs) and
// the Test panel of Simulate (workspaces/simulate-test.js) both go through these steps, so they give the same numbers.
//
//   firstChecks(test)             the checks that need no replay: the files, the sheet, the lattice
//   baseline(test, evalBatch)     two replays with the scene's own values (one with twice the iterations): the replay's
//                                 noise, and the checks that need a replay
//   plan(test)                    what the search looks for: the box of values, the start, what stays fixed
//   search(test, …)               the CMA-ES search (fit.js), which hands its state on after every generation
//   held(test, values, …)         does the test hold each value, against the replay's noise (the larger of: at the scene's
//                                 values, at that set)
//   documents(test, …)            the values file ('weave-calibration'), the scene with the values, a summary
//   run(test, …)                  all of it in order, with an event for each step
//
// Where a replay runs is the caller's: evalBatch(jobs) takes [{values, opts, tag}] and gives the results of
// index.js · evaluate in the same order (worker processes in Node, Web Workers in the page). A job with a tag is one to
// keep: base, base_twice, final, final_twice. No DOM and no files.
import * as checks from './checks.js';
import * as fit from './fit.js';
import * as rp from './replay.js';
import { misfits, objectiveOf, weightsOf, sceneWith } from './index.js';

const pc = (v) => `${(100 * v).toFixed(1)} %`;
/** a result of evaluate() in one line */
export const misfitLine = (r) => `force misfit ${pc(r.force.rel)} (${r.force.rms.toFixed(1)} N of ${r.force.peak.toFixed(0)} N), slide misfit ${pc(r.slide.rel)} (${r.slide.rms.toFixed(2)} mm)${r.bend && !r.bend.none ? `, bending misfit ${pc(r.bend.rel)} (${r.bend.rms.toFixed(2)} 1/m)` : ''}`;
/** the options of the second replay that measures the noise: twice the iterations a step */
export const twice = (test) => ({ step_iter: 2 * test.replay.step_iter, extra_iter: 2 * (test.replay.extra_iter || 0) });

export function firstChecks(test) {
  const list = [...checks.dataChecks(test), ...checks.modelChecks(test, test.model.topo)];
  return { list, verdict: checks.verdict(list) };
}

/** -> {base, twice, noise, list}: list holds the checks of a replay, to add to those of firstChecks */
export async function baseline(test, evalBatch) {
  const J = (r) => objectiveOf(test, r);
  const [a, b] = await evalBatch([{ values: test.rigValues, opts: {}, tag: 'base' }, { values: test.rigValues, opts: twice(test), tag: 'base_twice' }]);
  return { base: a, twice: b, noise: Math.abs(J(b) - J(a)), list: checks.replayChecks(test, a.run, b.run, (run) => J({ ...misfits(test, run) })) };
}

export const DEFAULT_BOX = { mu: [0.1, 1.2], torsion_factor: [0.2, 3.0], stick_strength: [2e4, 2e6], activation: [0.0, 1.0], stiffness: [0.5, 1.8] };
/** -> {box, start, fixed, generations, lambda, sigma0, seed, patience}; over: {generations, lambda} in place of the sheet's */
export function plan(test, over = {}) {
  const F = test.fit, sc0 = test.model.sc, P = rp.PARAMS, cur = (k) => (P[k] ? P[k][0](sc0) : sc0.beam[k]);
  const box = F.box || DEFAULT_BOX;
  const start = Object.fromEntries(Object.keys(box).map(k => [k, Math.min(Math.max(F.start && F.start[k] != null ? F.start[k] : cur(k), box[k][0] * 1.0001), box[k][1] * 0.9999)]));
  if ('activation' in start && !(F.start && F.start.activation != null)) start.activation = Math.min(start.activation, 0.7);
  const fixed = { ...test.rigValues, ...(Object.keys(box).some(k => /_(flat|edge|twist)$/.test(k)) ? { beam_mode: 'advanced' } : { beam_mode: 'simple' }) };
  return { box, start, fixed, generations: +(over.generations || F.generations || 10), lambda: +(over.lambda || F.lambda || 8), sigma0: F.sigma0 ?? 0.25, seed: F.seed ?? 1, patience: F.patience ?? 2 };
}

/** the search. state: what an earlier search handed to onGeneration, to go on from it. -> the result of fit.fitStage */
export function search(test, { noise = 0, evalBatch, state = null, onGeneration = null, over = {} }) {
  const p = plan(test, over);
  return fit.fitStage({ name: test.name, box: p.box, start: p.start, fixed: p.fixed, slideWeight: weightsOf(test), noise, patience: p.patience, generations: p.generations, lambda: p.lambda, sigma0: p.sigma0, seed: p.seed, state,
    evaluate: (list) => evalBatch(list.map(values => ({ values, opts: {} }))), onGeneration });
}

/** does the test hold each value: each one × 0.8 and × 1.25 against the set, and the set once more with twice the
 *  iterations (the replay's noise at this set; S26, 19 Dec 2026: 0.013, against 0.022 with the scene's own values).
 *  noise: the replay's noise at the scene's own values (baseline). A value counts as held against the larger of the two
 *  noises, so that a set which happens to replay quietly does not make its values look firmer than the test is.
 *  -> {J0, sens, base (the replay of the set), twice, noise_at_set, held, thresholds} */
export async function held(test, values, { evalBatch, noise = 0 }) {
  const J = (r) => objectiveOf(test, r); let again = null;
  const H = await fit.heldCheck({ values, slideWeight: weightsOf(test), noise: 0, evaluate: async (list) => {
    const R = await evalBatch([...list.map((v, i) => ({ values: v, opts: {}, tag: i === 0 ? 'final' : null })), { values: list[0], opts: twice(test), tag: 'final_twice' }]);
    again = R.pop(); return R;
  } });
  const noiseAt = Math.abs(J(again) - J(H.base));
  return { ...H, twice: again, noise_at_set: noiseAt, ...fit.heldClasses(H.sens, Math.max(noise, noiseAt)) };
}

/** the files of a fit, as objects: {name, mode, calibration, scene, summary}. app: the entry of sources.json for Simulate */
export function documents(test, { res, H, base = null, noise = 0, list = [], app = null, minutes = null }) {
  const F = test.fit, v = checks.verdict(list), mode = res.best.beam_mode || 'simple', cname = `${test.name}.${mode}`;
  const nHeld = Object.values(H.held).filter(s => s !== 'not held').length, nAll = Object.keys(H.held).length;
  const scene = sceneWith(test, res.best);
  const calibration = fit.calibrationDoc({ name: cname, values: res.best, sceneJSON: scene, material: test.sheet.material || null, held: H.held, app, checks: list.map(c => ({ id: c.id, state: c.state, value: c.value })),
    status: `provisional: the test holds ${nHeld} of ${nAll} values` + (v.warns.length ? `; checks with a warning: ${v.warns.join(', ')}` : '') + (v.fails.length ? `; fitted although these checks failed: ${v.fails.join(', ')}` : ''),
    fit: { case: test.name, test: test.sheet.test || null, solver: 'CPU', objective: +res.J.toFixed(4), force_misfit: +H.base.force.rel.toFixed(4), slide_misfit: +H.base.slide.rel.toFixed(4), replays: res.evaluations, generations: res.generations, stopped: res.message,
      baseline: base ? { force_misfit: +base.force.rel.toFixed(4), slide_misfit: +base.slide.rel.toFixed(4) } : null, noise: +noise.toFixed(4), noise_at_set: H.noise_at_set != null ? +H.noise_at_set.toFixed(4) : null,
      slide_weight: F.slide_weight, bend_weight: F.bend_weight || 0, bend_misfit: H.base.bend && !H.base.bend.none ? +H.base.bend.rel.toFixed(4) : null, slide_weights: F.weights || null, sensitivity: H.sens, replay: test.replay, weave_phase: test.sheet.weave_phase ?? null },
    conditions: [test.rig.probe.clamp === false ? 'probe knot fastened as a pin: the laths can turn about it' : 'probe knot fastened and held against turning',
      test.replay.probe === 'rope' ? `probe pulled by a rope towards a pulley ${test.replay.rope_len} below it, from a pre-load of ${test.replay.pretension}` : 'probe driven along its axis', `${test.replay.cycles} cycle${test.replay.cycles === 1 ? '' : 's'} to ${test.replay.dmax}, one after the other with no reset`] });
  const summary = { name: test.name, best: res.best, J: res.J, message: res.message, held: H.held, sens: H.sens, noise, noise_at_set: H.noise_at_set ?? null, checks: list, minutes };
  return { name: cname, mode, calibration, scene, summary };
}

/**
 * The whole workflow. opts:
 *   evalBatch              where the replays run (see the head of this file)
 *   upto 'checks' | 'fit'  stop after the checks, or go on to the fit
 *   force                  fit although a check failed (the sheet can say so too: fit.force)
 *   have {base, twice, noise, list}   a baseline that was already made (the panel's Check before its Fit)
 *   state                  a search to go on from
 *   res                    a search that had already stopped (its result), when only the held check is left to do
 *   over {generations, lambda}
 *   app                    the entry of sources.json for Simulate, for the values file
 *   on(event, data)        'checks' {list, verdict, replayed} · 'baseline' {base, noise} · 'generation' {state, info} ·
 *                          'stopped' {res} · 'held' {H} · 'done' {docs}; may return a promise (the state is saved there)
 * -> {ok, why, list, verdict, base, noise, res, H, docs}
 */
export async function run(test, { evalBatch, upto = 'fit', force = false, have = null, state = null, res: found = null, over = {}, app = null, on = () => {} }) {
  const t0 = Date.now(), minutes = () => +((Date.now() - t0) / 60e3).toFixed(1);
  force = force || !!test.fit.force;
  const first = firstChecks(test); let list = first.list;
  if (upto === 'fit' && !first.verdict.ok && !force) { await on('checks', { list, verdict: first.verdict, replayed: false }); return { ok: false, why: first.verdict.fails, list, verdict: first.verdict }; }
  const B = have || await baseline(test, evalBatch);
  list = [...list, ...B.list];
  const verdict = checks.verdict(list);
  await on('baseline', { base: B.base, twice: B.twice, noise: B.noise, list: B.list });
  await on('checks', { list, verdict, replayed: true });
  if (upto === 'checks') return { ok: verdict.ok, why: verdict.fails, list, verdict, base: B.base, twice: B.twice, noise: B.noise, baseline: B };
  if (!verdict.ok && !force) return { ok: false, why: verdict.fails, list, verdict, base: B.base, twice: B.twice, noise: B.noise, baseline: B };
  const res = found || await search(test, { noise: B.noise, evalBatch, state, over, onGeneration: (S, info) => on('generation', { state: S, info, minutes: minutes() }) });
  if (!found) await on('stopped', { res });
  const H = await held(test, res.best, { evalBatch, noise: B.noise });
  await on('held', { H, minutes: minutes() });
  const docs = documents(test, { res, H, base: B.base, noise: B.noise, list, app, minutes: minutes() });
  await on('done', { docs });
  return { ok: true, list, verdict, base: B.base, twice: B.twice, noise: B.noise, baseline: B, res, H, docs };
}
