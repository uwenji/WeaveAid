// Test fit · write a "test to play" for the Simulate workspace (shared/testfit/live.js).
//   node tools/testplay.mjs <test folder | sheet.json> [values.json | .calibration.json] [name]
// One replay of the test with the given values (the scene's own when none are given), with the whole state kept at every
// turn of the travel. Written to examples/tests/<name>.test.json: the scene with the values, the lattice, the UTM record
// (every tenth row), the rig, the replay and its kept states. The address  weave/?test=<name>#simulate  opens it:
// the weave relaxes, the probe knot is fastened, the rope comes to its pre-load, and Run plays the test.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import * as TF from '../shared/testfit/index.js';
import { loadTest } from './testfit.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const [sheetArg, valuesArg, nameArg] = process.argv.slice(2);
if (!sheetArg) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 7).map(l => l.replace(/^\/\/ ?/, '')).join('\n')); process.exit(0); }
const test = loadTest(sheetArg), given = valuesArg ? (v => v.values || v.best || v)(JSON.parse(fs.readFileSync(valuesArg, 'utf8'))) : {};
const values = { ...test.rigValues, ...given }, name = (nameArg || test.name).replace(/[^\w.-]+/g, '_');
const n = test.replay.n_steps, cyc = test.replay.cycles, turns = Array.from({ length: cyc }, (_, c) => (2 * c + 1) * n);
const t0 = Date.now(), r = TF.evaluate(test, values, { keep: [0, ...turns, 2 * n * cyc] });
const round = (a, p) => Array.from(a, v => +v.toFixed(p));
// the UTM record, thinned: the head of the file, then every tenth row
const utmText = TF.data.thinUTM(fs.readFileSync(path.join(test.dir, 'data', test.sheet.utm), 'utf8'), 10);
const K = Object.fromEntries(Object.entries(r.run.knots).map(([k, v]) => [k, { over: v.over, under: v.under, bend_over: v.bend_over, bend_under: v.bend_under }]));
const bundle = {
  format: 'weave-test-play', version: 2, name, made: new Date().toISOString().slice(0, 10), test: test.sheet.test || null, values,
  scene: TF.sceneWith(test, values), mesh: { name: test.sheet.mesh, base64: fs.readFileSync(path.join(test.dir, 'data', test.sheet.mesh)).toString('base64') },
  utm: { name: test.sheet.utm, text: utmText },
  rig: { probe: test.rig.probe, knots: test.rig.knots, laths: test.rig.laths, top: test.rig.top, tapes: test.rig.tapes }, signs: test.signs, replay: test.replay,
  misfit: { force: r.force.rel, slide: r.slide.rel, bend: r.bend && !r.bend.none ? r.bend.rel : null, objective: TF.objectiveOf(test, r) },
  run: { d: r.run.d, f: r.run.f, cycle: r.run.cycle, branch: r.run.branch, resid: r.run.resid, knots: K },
  series: TF.series(test, r.run),                                   // test and replay at every point, for the Monitor's knot charts
  states: (r.run.states || []).map(s => ({ step: s.step, d: s.d, cycle: r.run.cycle[s.step], X: round(s.X, 7), Q: round(s.Q, 7), u: round(s.u, 6) })),
};
const dir = path.join(HERE, '..', 'examples', 'tests'); fs.mkdirSync(dir, { recursive: true });
const out = path.join(dir, `${name}.test.json`); fs.writeFileSync(out, JSON.stringify(bundle));
console.log(`written ${out} (${Math.round(fs.statSync(out).size / 1024)} kB, replay ${((Date.now() - t0) / 60e3).toFixed(1)} min: force ${(100 * r.force.rel).toFixed(1)} %, slides ${(100 * r.slide.rel).toFixed(1)} %)`);
console.log(`address: weave/?test=${name}#simulate`);
