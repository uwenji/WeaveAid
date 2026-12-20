// Test fit · write the report of a fit as one page, from a test folder, without the browser.
//   node tools/testreport.mjs <test folder | sheet.json> [out.html]
// Reads the folder's runs (runs/<tag>_base.json, _base_twice.json, _final.json, _final_twice.json, _summary.json,
// _state.json) and writes export/<name>.report.html. The page is the one "Export report" of Simulate › Test writes
// (shared/testfit/report.js), without the pictures of the knots: those are taken in the view.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import * as TF from '../shared/testfit/index.js';
import { reportPage } from '../shared/testfit/report.js';
import { loadTest } from './testfit.mjs';
const [arg, outArg] = process.argv.slice(2);
if (!arg) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 6).map(l => l.replace(/^\/\/ ?/, '')).join('\n')); process.exit(0); }
const test = loadTest(arg), rd = (f) => { try { return JSON.parse(fs.readFileSync(path.join(test.runs, `${test.tag}_${f}.json`), 'utf8')); } catch { return null; } };
const base = rd('base'), fit = rd('final'), twice = rd('final_twice'), sum = rd('summary'), state = rd('state'), baseTwice = rd('base_twice');
if (!base && !fit) { console.error(`no replay in ${test.runs} for ${test.tag}: run  node tools/testfit.mjs  first`); process.exit(1); }
const J = (r) => TF.objectiveOf(test, TF.misfits(test, r.run));
const R = { base, fit: fit && sum ? fit : null, twice, best: sum && sum.best, held: sum && sum.held, sens: sum && sum.sens, message: (sum && sum.message) || (state && state.message),
  noise: sum && sum.noise != null ? sum.noise : base && baseTwice ? Math.abs(J(base) - J(baseTwice)) : NaN, noiseAt: sum && sum.noise_at_set != null ? sum.noise_at_set : fit && twice ? Math.abs(J(fit) - J(twice)) : NaN,
  box: state && state.keys, fixed: state && state.fixed, log: state && state.log, pictures: null, made: new Date().toISOString().slice(0, 10) };
const out = path.resolve(outArg || path.join(test.exportDir, `${test.name}.report.html`)); fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, reportPage(test, R));
console.log(`written ${out} (${Math.round(fs.statSync(out).size / 1024)} kB)`);
