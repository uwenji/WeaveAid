// Test fit · the checks a test has to pass before its numbers may steer a fit.
// Each of them stands for a wrong turn that a good-looking misfit hid in the first calibration of PET-G S26 (Dec 2026):
// a weave lying upside down, slides compared by size only, steps that had not come to rest, a zero taken over the whole
// test, a knot the camera lost where it slid most, and a search that ranked sets by differences below the replay's noise.
//
//   dataChecks(test)                  from the files and the sheet alone, no replay
//   modelChecks(test, topo)           needs the lattice: is the lath with the O tape on top in the model?
//   replayChecks(test, run, run2)     needs one replay with the scene's own values (and one with twice the iterations)
// -> [{id, title, state: 'ok' | 'warn' | 'fail' | 'unknown', value, note, way_out}]
// A fit goes ahead when no check says 'fail'. 'unknown' means the files do not say: it does not stop a fit, and it is listed.
import { slideTargets, forceTargets, utmSummary, turningTimes, phaseOf, bendMisfit } from './data.js';
import { overAgrees } from './replay.js';

const C = (id, title, state, value, note = '', way_out = '') => ({ id, title, state, value, note, way_out });
const pct = (v) => `${Math.round(100 * v)} %`;
const worst = (a) => (a.includes('fail') ? 'fail' : a.includes('warn') ? 'warn' : a.includes('unknown') ? 'unknown' : 'ok');
const cName = (test, set) => { const k = (test.rig.knots || {})[set]; return k == null ? set : `c${k}`; };

/** checks on the UTM record, the slip file and the sheet. test: {rig, utm, slides (zeroed on rest), signs, replay} */
export function dataChecks(test) {
  const out = [], { utm, slides, rig } = test, sets = Object.keys(rig.knots || {});
  const info = (slides && slides.info) || { none: true };
  // 1 the pre-load: where each return ends against where the record starts
  if (!utm || utm.none) out.push(C('utm', 'UTM record', 'fail', 'none', 'There is no UTM record, so there is no force to fit.', 'Add the DataOnly file of the test to the sheet.'));
  else {
    const s = utmSummary(utm), ends = s.return_ends.filter(Number.isFinite), low = ends.length ? Math.min(...ends) : 0;
    const T0 = test.replay && test.replay.probe === 'rope' ? +(test.replay.pretension ?? 0) : 0;
    const gap = Math.abs(low + T0), tol = Math.max(0.5, 0.02 * s.peak);
    out.push(C('utm_zero', 'Force where each return ends', gap <= tol ? 'ok' : 'fail', `${ends.map(v => v.toFixed(1)).join(', ')} N`,
      gap <= tol ? (T0 ? `The returns end ${(-low).toFixed(1)} N under the start, and the sheet gives a pre-load of ${T0} N.` : 'The returns end where the record starts.')
        : `The returns end ${(-low).toFixed(1)} N under the start, and the sheet gives a pre-load of ${T0} N. The record was zeroed with the probe already pulling.`,
      gap <= tol ? '' : `Set the pre-load of the probe to about ${(-low).toFixed(1)} N on the sheet.`));
  }
  if (!slides || info.none || !sets.length) { out.push(C('slip', 'Slip file', 'unknown', 'none', 'No slip file, or no tracked knot on the sheet: the fit would use the force alone.', 'Add the .slides.json of the tracker and the knot of each tape set.')); return out; }
  // 2 the reading: curved laths through a camera, or the flat reading in the picture
  const curved = /curved/.test(info.model || '');
  out.push(C('slip_model', 'How the slides were read', curved && info.camera ? 'ok' : 'warn', curved ? `curved laths, lath ${info.thickness_mm && (info.thickness_mm['*'] ?? JSON.stringify(info.thickness_mm))} mm` : 'flat, no camera',
    curved ? 'Read from the 3-D model of the two bent laths.' : 'Read in the picture as if the laths were flat. On a dome the two under tapes then disagree by millimetres.',
    curved ? '' : 'In the tracker set a camera and the lath thickness, keep "curved laths" on, Run and export again.'));
  // 3 the zero of the slip file
  if (info.format === 'csv' || info.zero_frame == null) out.push(C('slip_zero', 'Zero of the slip file', 'unknown', 'not in the file', 'A .slides.csv does not say where its zero was taken. Here the slides are counted from the frames before the travel starts, so the fit is not touched.', 'Load the .slides.json.'));
  else {
    // the UTM time of the last zero frame: the frames of a knot carry their UTM time
    let tEnd = NaN; for (const s of Object.values(slides.sets)) for (let i = 0; i < s.frame.length; i++) if (s.frame[i] <= info.zero_to && Number.isFinite(s.t[i])) tEnd = Number.isFinite(tEnd) ? Math.max(tEnd, s.t[i]) : s.t[i];
    const single = info.zero_to == null, ok = single || !(tEnd > 0.5);
    out.push(C('slip_zero', 'Zero of the slip file', ok ? 'ok' : 'warn', single ? `frame ${info.zero_frame}` : `frames ${info.zero_frame} to ${info.zero_to}`,
      ok ? 'Taken before the probe moves.' : `The zero runs to ${tEnd.toFixed(0)} s of the test, so the file counts from a median of the test and not from rest. Here the slides are counted again from the frames before the travel starts.`,
      ok ? '' : 'In the tracker give "at rest from … to …" as a stretch before the light turns orange.'));
  }
  // 4 knot numbers and directions
  const miss = [], nodir = [];
  for (const set of sets) {
    const s = slides.sets[set]; if (!s) { miss.push(set); continue; }
    const sg = (test.signs && test.signs[set]) || {};
    for (const key of ['over', 'under']) if (!(sg[key] || s[key + 'Sign'])) nodir.push(`${set} ${key}`);
    if (s.knot != null && s.knot !== rig.knots[set]) miss.push(`${set} (file says c${s.knot}, sheet c${rig.knots[set]})`);
  }
  out.push(C('slip_sets', 'Tape sets of the sheet in the slip file', miss.length ? 'fail' : 'ok', miss.length ? miss.join(', ') : sets.map(s => `${s} = ${cName(test, s)}`).join(', '), miss.length ? 'These sets are missing from the file, or sit on another knot there.' : '', miss.length ? 'Correct the knot numbers in the tracker or on the sheet.' : ''));
  out.push(C('slip_direction', 'Direction of every slide', nodir.length ? 'fail' : 'ok', nodir.length ? `not known: ${nodir.join(', ')}` : 'all given',
    nodir.length ? 'With no direction a slide can only be compared by its size, and a weave lying upside down passes.' : 'A slide towards the wrong side counts as a misfit.',
    nodir.length ? 'In the tracker set + or − for the over and the under lath of each set (+: the tape runs with the lath\'s arc length in Simulate).' : ''));
  // 5 how much of the test each knot was seen, and where
  if (utm && !utm.none) {
    const s = utmSummary(utm), n_steps = 10, T = slideTargets(slides, utm, n_steps, s.cycles, Math.round(s.dmax)), rows = [], states = [];
    for (const set of sets) {
      if (!T[set]) continue;
      let all = 0, allOf = 0, top = 0, topOf = 0;
      for (const p of T[set]) { const seen = Math.min(p.n, p.of); all += seen; allOf += p.of; if (p.d >= 0.8 * s.dmax) { top += seen; topOf += p.of; } }
      const a = allOf ? all / allOf : 0, b = topOf ? top / topOf : 0;
      rows.push(`${cName(test, set)} ${pct(a)}, top fifth of the travel ${pct(b)}`); states.push(b < 0.5 ? 'warn' : a < 0.8 ? 'warn' : 'ok');
    }
    const st = worst(states);
    out.push(C('slip_seen', 'Frames read at each knot', st, rows.join(' · '), st === 'ok' ? '' : 'Where a knot was seen in under half of the frames, its slide rests on few readings. The fit can weigh each point by the share of frames read there (fit.weights "seen").',
      st === 'ok' ? '' : 'Look at the overlay of those frames in the tracker: a tape covered by the other lath, or out of the picture.'));
  }
  // 5b frames read from one under tape, and the bending of the laths in the file
  {
    const rows = [], states = [], have = [];
    for (const set of sets) {
      const o = slides.sets[set]; if (!o) continue;
      if (o.curv_over && o.curv_over.some(Number.isFinite)) have.push(cName(test, set));
      if (!o.under_tapes) continue;
      const one = o.under_tapes.filter(v => v === 1).length, sh = one / Math.max(o.t.length, 1);
      if (one) { rows.push(`${cName(test, set)} ${pct(sh)} of its frames`); states.push(sh > 0.5 ? 'warn' : 'ok'); }
    }
    if (rows.length) out.push(C('slip_one', 'Frames read from one under tape', worst(states), rows.join(' · '), 'There the other under tape was covered, and the under lath kept the curvature of the last frame that had both. On S26 such a reading is good to about 2 mm along the under lath. The fit can count such a frame as half a frame (fit.weights "quality").'));
    out.push(C('slip_bend', 'Bending of the laths in the slip file', have.length === sets.length ? 'ok' : 'unknown', have.length ? have.join(', ') : 'not in the file', have.length === sets.length ? 'The curvature of both laths at each knot is in the file, so the replay can be compared with it (fit.bend_weight).' : 'An export of the tracker from 18 Dec 2026 on carries the curvature of both laths (curved reading).', have.length === sets.length ? '' : 'Export again with a camera and curved laths.'));
  }
  // 6 the two under readings (flat reading only: the curved model ties them together)
  if (!curved) {
    const rows = [], states = [];
    for (const set of sets) {
      const s = slides.sets[set]; if (!s) continue;
      const gap = [], mag = []; for (let i = 0; i < s.t.length; i++) { if (Number.isFinite(s.u1[i]) && Number.isFinite(s.u2[i])) gap.push(Math.abs(s.u1[i] - s.u2[i])); if (Number.isFinite(s.under[i])) mag.push(Math.abs(s.under[i])); }
      const q = (a) => (a.sort((x, y) => x - y), a.length ? a[Math.min(a.length - 1, Math.floor(0.98 * a.length))] : 0), m = q(gap), r = q(mag);   // the 98th percentile: single stray frames do not count
      if (!m) continue; rows.push(`${cName(test, set)} ${m.toFixed(1)} mm apart on a slide of ${r.toFixed(1)} mm`); states.push(m > 0.5 * Math.max(r, 1) ? 'warn' : 'ok');
    }
    if (rows.length) { const st = worst(states); out.push(C('slip_under', 'The two under readings', st, rows.join(' · '), st === 'ok' ? '' : 'Both tapes are stuck to one lath, so the two readings should agree. Where they part, the flat reading is not the slide.', st === 'ok' ? '' : 'Export with a camera and curved laths.')); }
  }
  return out;
}

/** is the lath with the O tape also the model's over lath, at every tracked knot? Needs rig.laths: {K11: {over: [strand, knot along it]}} */
export function modelChecks(test, topo) {
  const { rig } = test, sets = Object.keys(rig.knots || {}), bad = [], unknown = [], good = [];
  const g = test.model && test.model.sc.loads && test.model.sc.loads.gravity && test.model.sc.loads.gravity.direction, top = rig.top || (g ? g.map(v => -v) : [0, 0, 1]);
  for (const set of sets) {
    const fr = rig.laths && rig.laths[set] && rig.laths[set].over;
    if (!fr) { unknown.push(set); continue; }
    const r = overAgrees(topo, rig.knots[set], fr, top);
    if (!r.known) unknown.push(set); else (r.agrees ? good : bad).push(cName(test, set));
  }
  if (!sets.length) return [];
  if (bad.length) return [C('over_lath', 'The lath with the O tape is on top in the model', 'fail', `not at ${bad.join(', ')}` + (good.length ? `; right at ${good.join(', ')}` : ''),
    bad.length === sets.length ? 'At every tracked knot the model has the other lath on top: the weave lies upside down.' : 'The model has the other lath on top at some tracked knots.',
    bad.length === sets.length ? 'Flip the weave: Weave, phase 1 (or "weave_phase": 1 on the sheet).' : 'Check the knot numbers, and use Flip knots at those knots if the built weave differs there.')];
  if (unknown.length) return [C('over_lath', 'The lath with the O tape is on top in the model', 'unknown', `not on the sheet for ${unknown.join(', ')}`, 'The sheet does not say which lath carries the O tape, so a weave lying upside down would not be noticed.', 'Give "laths": {"K11": {"over": [strand, knot along it]}} on the sheet.')];
  return [C('over_lath', 'The lath with the O tape is on top in the model', 'ok', good.join(', '))];
}

/** checks on a replay with the scene's own values. run2: the same set with twice the iterations per step (optional).
 *  objective: (run) -> number, the objective of the fit, to measure the replay's own noise. */
export function replayChecks(test, run, run2 = null, objective = null) {
  const out = [], { utm, slides, rig } = test, sets = Object.keys(rig.knots || {});
  // 1 relaxed before the load, and every step at rest
  const tol = (test.replay && test.replay.resid_tol) ?? 0.05, n = run.resid.length - 1;
  let late = 0, top = 0; for (let i = 1; i <= n; i++) { if (run.resid[i] > tol) late++; top = Math.max(top, run.resid[i]); }
  out.push(C('relaxed', 'The model is relaxed before the load', run.relax.converged ? 'ok' : 'fail', `${run.relax.iterations} iterations, residual ${run.relax.residual.toExponential(1)}`, run.relax.converged ? '' : 'The weave was still moving when the probe started.', run.relax.converged ? '' : 'Give the relaxation more iterations (replay.relax_iter).'));
  out.push(C('at_rest', 'Every step comes to rest', late === 0 ? 'ok' : late <= n / 3 ? 'warn' : 'fail', `${n - late} of ${n}`, late ? `${late} step${late === 1 ? '' : 's'} above the residual ${tol} (largest ${top.toExponential(1)}): the force and the slides read there are not those of a state at rest.` : '',
    late ? 'More iterations a step (replay.step_iter), or more on demand (replay.extra_iter). Up to a third of the steps is a warning: it shows in the replay\'s noise, which the fit respects. More than that stops the fit.' : ''));
  // 2 every tracked slide goes the same way in model and test
  if (slides && !slides.info.none && utm && !utm.none && sets.length) {
    const cyc = Math.max(...run.cycle) + 1, ns = n / (2 * cyc), dmax = 1e3 * Math.max(...run.d), T = slideTargets(slides, utm, ns, cyc, dmax), against = [], same = [], small = [];
    for (const set of sets) for (const key of ['over', 'under']) {
      const sg = (test.signs && test.signs[set] && test.signs[set][key]) || (slides.sets[set] && slides.sets[set][key + 'Sign']) || 0;
      if (!sg || !T[set]) continue;
      // over the first loading: the sum of sim × measured, where both are clear of the noise
      let dot = 0, big = 0; const floor = 0.15;
      for (let i = 0; i < ns; i++) { const m = T[set][i][key], s = sg * 1e3 * run.knots[set][key][i + 1]; if (!Number.isFinite(m)) continue; if (Math.abs(m) > floor && Math.abs(s) > floor) { dot += m * s; big++; } }
      const label = `${cName(test, set)} ${key}`;
      if (!big) small.push(label); else (dot >= 0 ? same : against).push(label);
    }
    const tot = same.length + against.length;
    out.push(C('slide_way', 'Slides go the same way in model and test', against.length === 0 ? 'ok' : against.length >= Math.max(2, tot / 2) ? 'fail' : 'warn', `${same.length} of ${tot}` + (small.length ? ` (${small.length} too small to tell)` : ''),
      against.length ? `Against the test on the first loading: ${against.join(', ')}.` : '', against.length ? 'Check the directions in the tracker, which lath is on top (weave phase), and the knot numbers.' : ''));
  }
  // 2b the laths bend the same way at rest in model and test (a lath that is hollow in one and humped in the other points to
  //    a wrong side, a wrong knot or a lattice that is not the built shape)
  if (slides && !slides.info.none && utm && !utm.none && sets.length) {
    const bm = bendMisfit(run, slides, utm, { names: sets });
    if (!bm.none) {
      const rows = [], off = [];
      for (const [k, r] of Object.entries(bm.rest)) { if (!Number.isFinite(r.test) || !Number.isFinite(r.model)) continue; const [set, key] = k.split('.'), label = `${cName(test, set)} ${key}`; rows.push(`${label} ${r.model.toFixed(1)} / ${r.test.toFixed(1)}`); if (Math.abs(r.model - r.test) > 2 && Math.sign(r.model) !== Math.sign(r.test)) off.push(label); }
      out.push(C('bend_rest', 'Bending of the laths at rest, model / test [1/m]', off.length ? 'warn' : 'ok', rows.join(' · '), off.length ? `Bent the other way: ${off.join(', ')}.` : 'Plus: convex towards the camera. The model comes from the lattice, the test from the tapes.', off.length ? 'Check the side the camera looks from (top on the sheet), the knot numbers, and whether the lattice is the shape that was built.' : ''));
    }
  }
  // 3 the replay's own noise
  if (run2 && objective) {
    const J1 = objective(run), J2 = objective(run2), noise = Math.abs(J2 - J1);
    out.push(C('noise', 'The replay\'s own noise', 'ok', noise.toFixed(4), `The objective is ${J1.toFixed(4)}, and ${J2.toFixed(4)} with twice the iterations a step. A fit cannot tell two sets apart that differ by less, and it stops when a generation gains less.`));
  }
  return out;
}

/** all checks in one list, with the verdict: may a fit start? */
export function verdict(checks) {
  const fails = checks.filter(c => c.state === 'fail'), warns = checks.filter(c => c.state === 'warn'), unknown = checks.filter(c => c.state === 'unknown');
  return { ok: fails.length === 0, fails: fails.map(c => c.id), warns: warns.map(c => c.id), unknown: unknown.map(c => c.id) };
}
/** the list as lines of text */
export function checksText(checks) {
  const mark = { ok: '✓', warn: '!', fail: '✗', unknown: '?' };
  return checks.map(c => `${mark[c.state]} ${c.title}: ${c.value}` + (c.note ? `\n    ${c.note}` : '') + (c.way_out ? `\n    Way out: ${c.way_out}` : '')).join('\n');
}
export { forceTargets, turningTimes, phaseOf };
