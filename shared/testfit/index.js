// Test fit · from a physical test to a set of values, and on to another weave.
//
//   a test folder        case.json (the sheet of the test) and data/: the scene, the lattice, the UTM record, the slip file
//   prepare(files)       reads them into one object: {sheet, rig, replay, signs, utm, slides, model: {sc, topo}}
//   evaluate(test, v)    one replay with the values v, and its misfits
//   checks               the list a test has to pass before a fit (checks.js)
//   fit                  the search, which can be stopped and gone on with (fit.js)
//   workflow.js          the steps from a test to a set of values in their order, for the tool and for the Test panel
//   worker.js, pool.js   replays in Web Workers of the page
//   live.js              plays a test on the solver of the Simulate workspace, for the address weave/?test=NAME#simulate.
//                        It is the one file here that touches the page, and nothing in this file imports it
//   a test to play       examples/tests/NAME.test.json, written by tools/testplay.mjs from a sheet and a set of values
//
// The sheet (case.json), all lengths of `replay` in the scene's units:
//   name, material, test             words
//   scene, mesh, utm, slides         file names in data/ (slides: the tracker's .slides.json, or its .slides.csv)
//   weave_phase                      0 as the scene has it, 1 flips every knot (which lath is on top)
//   probe    {knot: 82 | frame: [strand, knot along it], axis, fasten, clamp, sideways: 'free'}
//   knots    {K11: 75, …}            tape set of the tracker -> knot (the label in the view without the c). Without it the
//                                    knot each set was given in the tracker is used (the slip file carries it)
//   laths    {K11: {over: [strand, knot along it]}}   the lath that carries the O tape at each tracked knot
//   top      [x, y, z]               the side the tapes were seen from; by default against the scene's gravity
//   signs    {K11: {over: ±1, under: ±1}}   + when the tape runs with the lath's arc length in Simulate. Without it the
//                                    directions of the slip file are used (over_sign, under_sign)
//   replay   {dmax, n_steps, cycles, step_iter, ramp, extra_iter, probe: 'rope', rope_len, pretension, rope_k, …} (replay.js).
//            Without dmax and cycles, the largest travel of the UTM record (to the mm) and its number of cycles are used.
//   The shortest sheet: name, the four file names, probe {knot, fasten, clamp}, replay {probe, rope_len, pretension}
//   (calibration/new_test_template/case.json; workspace-plan/make-a-test-folder.html says how a folder is made)
//   fit      {slide_weight, bend_weight, weights: 'seen' | 'quality', fixed: {…}, box: {name: [lo, hi]}, sigma0,
//             generations, lambda, patience}
//
// The folder shared/testfit/ is written by hand and, but for live.js, has no DOM. It reads Simulate's solver from simulate/js/ and changes
// nothing there, so tools/import_apps.py can bring in a newer WeaveSim without touching it. The Test panel that calls
// it is workspaces/simulate-test.js. report.js writes the report of a fit as one page; shots.js takes the knot pictures
// in the view (browser only).
import * as data from './data.js';
import * as rp from './replay.js';
import * as checks from './checks.js';
import * as fit from './fit.js';

export { data, checks, fit };
export const replay = rp;

/** files: {sheet (parsed case.json), scene (parsed JSON), mesh (bytes), utm (text or null), slides (text, parsed JSON or null)} */
export function prepare(files) {
  const sheet = files.sheet || {};
  const model = rp.buildModel(files.scene, files.mesh, sheet.mesh || 'lattice.stl', sheet.weave_phase ?? null);
  const utm = data.parseUTM(files.utm || '');
  const slides = data.zeroOnRest(data.parseSlides(files.slides || ''));
  // the tracked knots: the sheet's, else the knot each tape set was given in the tracker (the slip file carries it)
  const slipKnots = Object.fromEntries(Object.entries(slides.sets).filter(([, s]) => Number.isFinite(s.knot)).map(([k, s]) => [k, s.knot]));
  const rig = { probe: { axis: [0, 0, -1], ...(sheet.probe || {}) }, knots: sheet.knots || slipKnots, laths: sheet.laths || {}, top: sheet.top || null, tapes: sheet.tapes || null };
  // directions: the sheet's, else the slip file's own
  const signs = {};
  for (const set of Object.keys(rig.knots)) {
    const a = (sheet.signs && sheet.signs[set]) || {}, s = slides.sets[set] || {};
    signs[set] = { over: a.over || s.overSign || 0, under: a.under || s.underSign || 0 };
  }
  // the travel and the number of cycles: the sheet's, else what the UTM record shows (its largest travel, to the mm)
  const rec = utm.none ? null : data.utmSummary(utm), fromRec = rec && rec.dmax > 0 ? { dmax: Math.round(rec.dmax) / 1e3, cycles: rec.cycles } : {};
  const replay = { n_steps: 10, cycles: 1, pin: 'z', step_iter: 12000, ramp: 5, ...fromRec, ...(sheet.replay || {}), ...rp.rigOptions(rig.probe) };
  const fitOpts = { slide_weight: 0.5, bend_weight: 0, weights: null, fixed: {}, ...(sheet.fit || {}) };
  // a bolted probe knot that holds its laths against turning needs the solver's rotational friction switch
  const rigValues = { ...(rig.probe.clamp === false ? {} : { rot_friction: 1 }), ...(fitOpts.fixed || {}) };
  return { sheet, name: sheet.name || 'test', rig, replay, fit: fitOpts, signs, utm, slides, model, rigValues, sceneJSON: files.scene };
}

/** one replay of the test with `values` on top of the scene's own, and how far it is from the measurements.
 *  -> {values, opts, run, force: {rel, rms, peak}, slide: {rel, rms, parts}} */
export function evaluate(test, values = {}, opts = {}) {
  const sc = rp.deepClone(test.model.sc);
  rp.applyValues(sc, values);
  const o = { ...test.replay, ...opts }, run = rp.replay(sc, test.model.topo, test.rig, o);
  return { values, opts: o, run, ...misfits(test, run, o) };
}
export function misfits(test, run, o = {}) {
  const fm = data.forceMisfit(run, test.utm, o.fit_cycles || null);
  const sm = data.slideMisfit(run, test.slides, test.utm, { fit_cycles: o.fit_cycles || null, signs: o.signs === 'free' ? null : (o.signs || test.signs), names: Object.keys(test.rig.knots), weights: test.fit.weights || null });
  const bm = data.bendMisfit(run, test.slides, test.utm, { fit_cycles: o.fit_cycles || null, names: Object.keys(test.rig.knots) });
  return { force: { rel: fm.rel, rms: fm.rms, peak: fm.peak }, slide: { rel: sm.rel, rms: sm.rms, range: sm.range, parts: sm.parts }, bend: { rel: bm.rel, rms: bm.rms, range: bm.range, parts: bm.parts, rest: bm.rest, none: !!bm.none } };
}
/** the objective of a result of evaluate() */
export const weightsOf = (test) => ({ slide: test.fit.slide_weight, bend: test.fit.bend_weight || 0 });
export const objectiveOf = (test, r) => fit.objective(r, weightsOf(test));

/** measurements and a replay at the points of the test, for a chart (data.js · series) */
export const series = (test, run = null) => data.series(test, run);

/** the scene with a set of values, as JSON (for the parameter file and for the calibrated scene) */
export function sceneWith(test, values) {
  const sc = rp.deepClone(test.model.sc); rp.applyValues(sc, values);
  return sc.toJSON();
}
