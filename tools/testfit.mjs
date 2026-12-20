#!/usr/bin/env node
// Test fit from the command line (Node 20 or newer, no browser). It runs shared/testfit/ on a test folder.
//
//   node tools/testfit.mjs check  <test folder> [--replay]    the checks before a fit; --replay adds those that need replays
//   node tools/testfit.mjs replay <test folder> [values.json] one replay with the scene's own values, with a set, or with
//                                                             a .calibration.json: the step for another weave of the same material
//   node tools/testfit.mjs fit    <test folder> [--resume] [--force]
//                                                             checks, the replay's noise, the search, which values the
//                                                             test holds, the parameter file and the calibrated scene.
//                                                             The same steps as the Test panel of Simulate: shared/testfit/workflow.js
//   node tools/testfit.mjs apply  <name.calibration.json> <scene.json> [out.json]   the values onto another scene
//
// A test folder holds case.json and data/ (shared/testfit/index.js says what the sheet takes). In place of the folder the
// path of another sheet in it can be given (case_curved.json: its results are named testfit_curved_…). Results go to runs/
// and export/. Options: WORKERS=8 replays at a time; GENERATIONS, LAMBDA; REPLAY_JSON='{"step_iter":1500,"cycles":1}'
// for a quick trial. --force starts a fit although a check failed.
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as TF from '../shared/testfit/index.js';
import * as WF from '../shared/testfit/workflow.js';

const HERE = path.dirname(fileURLToPath(import.meta.url)), SELF = fileURLToPath(import.meta.url);
const [cmd, folderArg, ...rest] = process.argv.slice(2);
const flag = (f) => rest.includes(f);
const WORKERS = +(process.env.WORKERS || 8);

export function loadTest(folder) {
  // a folder with case.json, or the path of a sheet in such a folder (a second sheet of the same test, e.g. case_curved.json)
  const given = path.resolve(folder), isFile = fs.existsSync(given) && fs.statSync(given).isFile();
  const dir = isFile ? path.dirname(given) : given, D = path.join(dir, 'data'), sheetFile = isFile ? given : path.join(dir, 'case.json');
  if (!fs.existsSync(sheetFile)) throw new Error(`no case.json in ${dir}`);
  const sheet = JSON.parse(fs.readFileSync(sheetFile, 'utf8'));
  const need = (k) => { const f = path.join(D, sheet[k] || ''); if (!sheet[k] || !fs.existsSync(f)) throw new Error(`case.json "${k}": ${sheet[k] ? `no file ${f}` : 'not given'}`); return f; };
  const opt = (k) => (sheet[k] && fs.existsSync(path.join(D, sheet[k])) ? fs.readFileSync(path.join(D, sheet[k]), 'utf8') : null);
  if (process.env.REPLAY_JSON) sheet.replay = { ...(sheet.replay || {}), ...JSON.parse(process.env.REPLAY_JSON) };
  const test = TF.prepare({ sheet, scene: JSON.parse(fs.readFileSync(need('scene'), 'utf8')), mesh: new Uint8Array(fs.readFileSync(need('mesh'))), utm: opt('utm'), slides: opt('slides') });
  test.dir = dir; test.sheetFile = sheetFile; test.runs = path.join(dir, 'runs'); test.exportDir = path.join(dir, 'export');
  test.tag = 'testfit' + path.basename(sheetFile, '.json').replace(/^case/, '');          // results of case_curved.json are named testfit_curved_…
  return test;
}

// ------------------------------------------------------------------------------------------------ replays in worker processes
let seq = 0;
function evalOne(sheetFile, values, opts, tag = null) {
  const dir = path.dirname(sheetFile);
  return new Promise((resolve, reject) => {
    const out = tag ? path.join(dir, 'runs', tag + '.json') : path.join(os.tmpdir(), `testfit_${process.pid}_${seq++}.json`);
    const ch = spawn(process.execPath, [SELF, '_one', sheetFile, JSON.stringify(values), JSON.stringify(opts || {}), out], { stdio: ['ignore', 'ignore', 'pipe'], env: process.env });
    let err = ''; ch.stderr.on('data', (d) => { err += d; });
    ch.on('close', (code) => {
      if (code !== 0) return reject(new Error(`replay failed (${code}): ${err.slice(0, 600)}`));
      const r = JSON.parse(fs.readFileSync(out, 'utf8')); if (!tag) fs.unlinkSync(out); resolve(r);
    });
  });
}
/** jobs: [{values, opts, tag}] -> results in the same order, `workers` at a time */
export async function evalBatch(sheetFile, jobs, workers = WORKERS) {
  const res = new Array(jobs.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(workers, jobs.length) }, async () => { while (next < jobs.length) { const i = next++; res[i] = await evalOne(sheetFile, jobs[i].values, jobs[i].opts, jobs[i].tag || null); } }));
  return res;
}

const line = WF.misfitLine;

async function main() {
  if (cmd === '_one') {                                             // a worker: one replay, written to a file
    const test = loadTest(folderArg), values = JSON.parse(rest[0] || '{}'), opts = JSON.parse(rest[1] || '{}');
    fs.mkdirSync(path.dirname(rest[2]), { recursive: true });
    fs.writeFileSync(rest[2], JSON.stringify(TF.evaluate(test, values, opts)));
    return;
  }
  if (cmd === 'apply') {
    const cal = JSON.parse(fs.readFileSync(folderArg, 'utf8')), file = rest[0], out = rest[1] || file.replace(/\.json$/, '') + `.${cal.name}.json`;
    const sc = TF.replay.Scene.fromJSON(JSON.parse(fs.readFileSync(file, 'utf8')), 'scene'); TF.replay.applyValues(sc, cal.values);
    fs.writeFileSync(out, JSON.stringify(sc.toJSON(), null, 1)); console.log(`written ${out}`);
    if (cal.solver && cal.solver.subdivisions != null && sc.weave.subdivisions !== cal.solver.subdivisions) console.log(`! the calibration was made with ${cal.solver.subdivisions} subdivisions, this scene has ${sc.weave.subdivisions}: strength and stick_strength may not carry over`);
    return;
  }
  if (!['check', 'replay', 'fit'].includes(cmd) || !folderArg) { console.log(fs.readFileSync(SELF, 'utf8').split('\n').slice(1, 17).map(l => l.replace(/^\/\/ ?/, '')).join('\n')); process.exit(cmd ? 1 : 0); }
  const test = loadTest(folderArg), dir = test.sheetFile, TAG = test.tag; fs.mkdirSync(test.runs, { recursive: true });
  const t0 = Date.now(), min = () => ((Date.now() - t0) / 60e3).toFixed(1);
  const J = (r) => TF.objectiveOf(test, r);

  if (cmd === 'replay') {
    const values = { ...test.rigValues, ...(rest[0] && !rest[0].startsWith('--') ? (v => v.values || v)(JSON.parse(fs.readFileSync(rest[0], 'utf8'))) : {}) };
    const r = TF.evaluate(test, values); console.log(line(r), `· objective ${J(r).toFixed(4)} · ${r.run.seconds.toFixed(0)} s`);
    fs.writeFileSync(path.join(test.runs, `${TAG}_replay.json`), JSON.stringify(r)); return;
  }

  // the workflow of shared/testfit/workflow.js, with the replays in worker processes and the results written to runs/ and export/
  const evalJobs = (jobs) => evalBatch(dir, jobs.map(j => ({ ...j, tag: j.tag ? `${TAG}_${j.tag}` : null })), jobs.some(j => j.tag === 'final') ? Math.max(WORKERS, Math.min(jobs.length, 16)) : WORKERS);
  const stateFile = path.join(test.runs, `${TAG}_state.json`), force = flag('--force') || !!test.fit.force;
  if (cmd === 'check' && !flag('--replay')) {                        // the checks that need no replay
    const { list, verdict } = WF.firstChecks(test);
    console.log(TF.checks.checksText(list)); fs.writeFileSync(path.join(test.runs, `${TAG}_checks.json`), JSON.stringify({ checks: list, verdict, noise: 0 }, null, 1));
    console.log(verdict.ok ? '\nA fit may start.' : `\nNo fit yet: ${verdict.fails.join(', ')}.`); process.exit(verdict.ok ? 0 : 2);
  }
  let state = null;
  if (cmd === 'fit' && flag('--resume')) { if (!fs.existsSync(stateFile)) throw new Error(`--resume: no ${stateFile}`); state = JSON.parse(fs.readFileSync(stateFile, 'utf8')); console.log(`[fit] going on after generation ${state.cma.gen}, ${state.log.length} replays, best ${state.best.J.toFixed(4)}`); }
  const sources = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'sources.json'), 'utf8'));
  let noise = 0;
  const out = await WF.run(test, { evalBatch: evalJobs, upto: cmd === 'check' ? 'checks' : 'fit', force, state, app: sources.simulate,
    over: { generations: process.env.GENERATIONS, lambda: process.env.LAMBDA },
    on: (ev, d) => {
      if (ev === 'baseline') { noise = d.noise; console.log(`[baseline] ${line(d.base)} · objective ${J(d.base).toFixed(4)} (${min()} min)`); }
      if (ev === 'checks') { console.log(TF.checks.checksText(d.list)); fs.writeFileSync(path.join(test.runs, `${TAG}_checks.json`), JSON.stringify({ checks: d.list, verdict: d.verdict, noise }, null, 1)); }
      if (ev === 'generation') { const S = d.state, g = d.info; fs.writeFileSync(stateFile + '.tmp', JSON.stringify(S)); fs.renameSync(stateFile + '.tmp', stateFile); console.log(`[fit] generation ${g.gen} · ${g.evals} replays · best ${g.best.toFixed(4)} · step ${g.sigma.toFixed(3)} · ${min()} min · ${JSON.stringify(Object.fromEntries(Object.entries(S.best.values).map(([k, x]) => [k, +x.toPrecision(3)])))}`); }
      if (ev === 'stopped') console.log(`[fit] stopped: ${d.res.message}. Objective ${d.res.J.toFixed(4)} after ${d.res.evaluations} replays.`);
      if (ev === 'held') console.log(`[held] ${Object.entries(d.H.held).map(([k, s]) => `${k} ${s}`).join(' · ')} · the replay's noise at this set ${d.H.noise_at_set.toFixed(4)}, held against the larger of this and ${noise.toFixed(4)} (${min()} min)`);
    } });
  if (cmd === 'check') { console.log(out.ok ? '\nA fit may start.' : `\nNo fit yet: ${out.why.join(', ')}.`); process.exit(out.ok ? 0 : 2); }
  if (!out.ok) { console.log(`\nNo fit: ${out.why.join(', ')} failed. (--force starts it anyway, and so does "force": true under fit in the sheet.)`); process.exit(2); }
  // the files
  const docs = out.docs;
  fs.mkdirSync(test.exportDir, { recursive: true });
  const calFile = path.join(test.exportDir, `${docs.name}.calibration.json`); fs.writeFileSync(calFile, JSON.stringify(docs.calibration, null, 1));
  const sceneFile = path.join(test.dir, 'data', test.sheet.scene.replace(/\.json$/, '') + `.${TAG}.${docs.mode}.json`); fs.writeFileSync(sceneFile, JSON.stringify(docs.scene, null, 1));
  fs.writeFileSync(path.join(test.runs, `${TAG}_summary.json`), JSON.stringify(docs.summary, null, 1));
  console.log(`[done] ${line(out.H.base)}\n  ${calFile}\n  ${sceneFile}`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === SELF) main().catch((e) => { console.error(e.message || e); process.exit(1); });
