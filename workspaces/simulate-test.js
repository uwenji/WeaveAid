// Simulate · Test: from a physical test to a set of values, in the Test panel and the Monitor (Ji, 19 Dec 2026: "change
// the code of test (fitting) interface, monitor as you suggested … the new standard workflow").
//
// The panel follows the draft of 18 Dec (calibration/…/workflow_review.html, 6 B): the test, its knots, the checks, the
// fit, and what to do with the result. The layout is a first one and Ji's to redraw; what the panel does is
// shared/testfit/workflow.js, the same steps as  node tools/testfit.mjs fit <test folder>.
//
//   Open test…        a test folder (case.json and data/), or its files together, or a test to play (.test.json).
//                     What  node tools/testfit.mjs fit  left in the folder's runs/ and export/ shows as the result,
//                     unless this browser went further itself.
//                     The scene and the lattice open in the view, the probe knot is fastened and tied to its rope:
//                     Run plays the test (shared/testfit/live.js)
//   checks            those that need no replay at once; Check runs the two replays the others need
//   Fit, Stop         the search, with its replays in background workers (shared/testfit/pool.js). It is saved after
//                     every generation in the browser's storage, so Fit goes on where it stopped
//   Replay            (play bar) the test from its start in the view, with the fitted values when there is a fit
//   Export report…    one page: force, slides, bending, the knots as pictures, the values, what the graphs say
//   Export values…    the values file (.calibration.json), which another scene of the same material and section takes:
//                     File menu, Open values…
//   Monitor › Test    slides and bending at the tracked knots, tapes against replay against the play in the view; the
//                     objective of every replay of the search
//
// Nothing of the app is replaced. Its own "UTM test" and "Calibration" sections stay under All.
import * as TF from '../shared/testfit/index.js';
import * as WF from '../shared/testfit/workflow.js';
import { makePool, STOPPED } from '../shared/testfit/pool.js';
import * as live from '../shared/testfit/live.js';
import { drawPlot, watchCanvas } from '../simulate/js/plot.js';

export const TIPS = {
  test: 'A test is a folder: case.json, the sheet of the test (probe, knots, replay, fit), and data/ with the scene, the lattice, the UTM record and the slip file of the tracker. Open the folder, or those files together. A fit that the command line left in the folder shows here too.',
  checks: 'Each check stands for a wrong turn that a good-looking fit can hide. Fit stays off while a check has failed. Open a check to read what it found and the way out.',
  fit: 'Replays the test with many sets of values and keeps the set closest to the measurements: force, slides and bending. The replays run in the background. The search is saved after every generation, so Fit goes on where it stopped.',
  mon: 'The tracked knots at every step of the test. Dots: what the tapes read. Replay: the last replay of the Test panel. Live: the test as it is played in the view. Hover for the values.',
};
const NAMES = { mu: 'friction μ', torsion_factor: 'torsion factor', stick_strength: 'stick strength', activation: 'activation', stiffness: 'stiffness factor', strength: 'contact strength', rot_factor: 'rotational friction factor',
  activation_flat: 'activation, flat', activation_edge: 'activation, on edge', activation_twist: 'activation, twist', stiffness_flat: 'stiffness, flat', stiffness_edge: 'stiffness, on edge', stiffness_twist: 'stiffness, twist' };
const MARK = { ok: '✓', warn: '!', fail: '✕', unknown: '?' }, SAID = { ok: 'passed', warn: 'warning', fail: 'failed', unknown: 'the files do not say' };
const KEY = 'weave.testfit:';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pc = (v) => (Number.isFinite(v) ? `${(100 * v).toFixed(1)} %` : '—');
const num = (v) => (!Number.isFinite(v) ? '—' : Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en-GB') : String(+v.toPrecision(4)));
const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
const mins = (ms) => { const s = Math.round(ms / 1000); return s < 90 ? `${s} s` : `${Math.round(s / 60)} min`; };
const base = (p) => String(p || '').split(/[\\/]/).pop();

/** the sheets among opened files: case*.json first; else small JSON files that name a scene and a lattice. Newest first. */
async function findSheets(files) {
  const rel = (f) => f.webkitRelativePath || f.name, aside = (f) => /(^|\/)(runs|export|harness|node_modules)\//.test(rel(f));
  let cand = files.filter(f => /^case.*\.json$/i.test(f.name) && !aside(f));
  if (!cand.length) cand = files.filter(f => /\.json$/i.test(f.name) && f.size < 3e5 && !aside(f));
  const out = [];
  for (const f of cand) { try { const j = JSON.parse(await f.text()); if (j && typeof j === 'object' && j.scene && j.mesh) out.push({ file: f, name: f.name, json: j, text: JSON.stringify(j) }); } catch (e) { /* not a sheet */ } }
  return out.sort((a, b) => b.file.lastModified - a.file.lastModified);
}

export function mount(m) {
  const app = m.WS.app, A = app.A, root = m.root, $ = (id) => root.getElementById(id), body = $('testfit-body');
  if (!body || body.dataset.on) return null; body.dataset.on = '1';
  /** S: what the panel holds. ctx is what a fit has found so far, and what is kept in the browser's storage. */
  const S = m.testfit = { picked: [], sheets: [], sheet: null, from: '', files: null, names: {}, test: null, bundle: null, first: null, ctx: {}, sig: '', busy: null, t0: 0, prog: null, pool: null, msg: '', warn: false, confirm: false, live: null, what: 'slide', hover: null, app: null, folds: {} };

  // ------------------------------------------------------------------------------------------------ the panel
  const info = (key) => `<button type="button" class="info" aria-label="About this" data-tip="${esc(TIPS[key])}">i</button>`;
  body.innerHTML = `
    <div class="wv-sub">test ${info('test')}</div>
    <div class="row buttons"><label class="btn file" id="tf-open-l"><input type="file" id="tf-open" multiple hidden>Open test…</label><select id="tf-sheet" title="the sheet of the test, when the folder holds several" hidden></select></div>
    <div class="readout" id="tf-msg" role="status"></div>
    <div id="tf-test"></div>
    <div id="tf-on" hidden>
      <div class="wv-sub">knots</div><div id="tf-knots"></div>
      <div class="wv-sub">checks ${info('checks')}</div><div id="tf-checks"></div>
      <div class="row buttons" id="tf-check-row"><button type="button" id="tf-check" class="btn" title="two replays with the scene's own values, one of them with twice the iterations: the checks that need a replay, and the replay's own noise">Check</button><span class="readout inline" id="tf-check-ro"></span></div>
      <div class="wv-sub">fit ${info('fit')}</div>
      <div class="row buttons"><button type="button" id="tf-fit" class="btn primary">Fit</button><button type="button" id="tf-stop" class="btn" disabled title="ends the replays that are under way; the search keeps what its last whole generation found">Stop</button><button type="button" id="tf-keep" class="btn" hidden>Keep</button></div>
      <div class="readout" id="tf-fit-ro" role="status"></div>
      <div id="tf-result"></div>
      <details class="sub" id="tf-values" hidden><summary>values</summary><div id="tf-values-b"></div></details>
      <div class="row buttons" id="tf-out"><button type="button" id="tf-export" class="btn" title="the values file (.calibration.json): another scene of the same material and section takes it through the File menu, Open values…">Export values…</button><button type="button" id="tf-report" class="btn" title="one page to keep or send: force, slides, bending, the knots as pictures, the values, what the graphs say. The pictures need the test played in the view once (Replay, on the play bar)">Export report…</button></div>
    </div>
    <input type="file" id="tf-values-file" accept=".json,application/json" hidden>`;
  const inp = $('tf-open'); if ('webkitdirectory' in inp && !/iPhone|iPad|Android/i.test(navigator.userAgent)) inp.webkitdirectory = true;   // a folder where the browser can pick one; else its files together
  const sum = $('sum-testfit');
  // a check the reader opened or closed stays so when the list is drawn again
  $('tf-checks').addEventListener('toggle', (e) => { const d = e.target; if (d && d.dataset && d.dataset.id) S.folds[d.dataset.id] = d.open; }, true);

  /** set the inside of an element only when it changed, so that a fold the reader opened stays as it is */
  const put = (el, html) => { if (el.__html !== html) { el.__html = html; el.innerHTML = html; } };
  const row = (label, value, title = '') => `<div class="wv-tf-row"${title ? ` title="${esc(title)}"` : ''}><span>${esc(label)}</span><span class="v">${esc(value)}</span></div>`;
  function say(text, warn = false) { S.msg = text || ''; S.warn = warn; const el = $('tf-msg'); el.textContent = S.msg; el.className = 'readout' + (warn && S.msg ? ' warn' : ''); }

  function renderTest() {
    const t = S.test, b = S.bundle, el = $('tf-test');
    if (!t && !b) { put(el, ''); return; }
    if (!t) {                                                       // a test to play: what its file says
      const mf = b.misfit || {}, o = b.replay || {};
      put(el, row('test to play', b.name) + (b.test ? row('what', b.test) : '') + row('replay', `${o.cycles} cycle${o.cycles === 1 ? '' : 's'} to ${num(1e3 * o.dmax)} mm`) +
        (mf.force != null ? row('misfit', `force ${pc(mf.force)} · slides ${pc(mf.slide)}${mf.bend != null ? ` · bending ${pc(mf.bend)}` : ''}`) : '') + '<div class="readout">Open its folder to check it and to fit.</div>');
      return;
    }
    const u = TF.data.utmSummary(t.utm), si = t.slides.info || {}, sets = Object.keys(t.slides.sets || {}), o = t.replay;
    put(el, row('name', t.name) +
      row('UTM record', u.none ? 'none' : `${u.cycles} cycle${u.cycles === 1 ? '' : 's'} to ${num(u.dmax)} mm · ${num(u.peak)} N`, S.names.utm) +
      row('slip file', si.none ? 'none' : `${sets.length} knot${sets.length === 1 ? '' : 's'} · ${/curved/.test(si.model || '') ? 'curved laths' : 'flat laths'}`, S.names.slides) +
      row('rig', o.probe === 'rope' ? `rope · pulley ${num(1e3 * o.rope_len)} mm below · pre-load ${num(o.pretension)} N` : 'probe moved along its axis') +
      row('replay', `${o.cycles} × ${o.n_steps} steps each way · ${num(o.step_iter)} iterations a step`));
  }
  const probeMode = (p) => (p.fasten === false ? 'free' : p.clamp === false ? 'swivel' : 'fixed');
  /** the probe knot fastened another way than the sheet says: the sheet as the panel holds it changes, the file does not */
  function setProbe(mode) {
    const sh = S.sheet; if (!sh || S.busy) return;
    const orig = sh.orig || sh.json, same = probeMode(orig.probe || {}) === mode, j = same ? orig : { ...JSON.parse(JSON.stringify(orig)), probe: { ...orig.probe, fasten: mode !== 'free', clamp: mode === 'fixed' } };
    const sh2 = { ...sh, json: j, text: JSON.stringify(j), orig: same ? undefined : orig }; S.sheets[S.sheets.indexOf(sh)] = sh2;
    useSheet(sh2).catch((err) => { console.error(err); say(String(err.message || err), true); render(); });
  }
  function renderKnots() {
    const t = S.test; if (!t) return; const sg = (v) => (v > 0 ? '+' : v < 0 ? '−' : '?');
    const p = t.rig.probe, pk = p.knot != null ? `c${p.knot}` : p.frame ? `lath ${p.frame[0]}, knot ${p.frame[1]}` : 'the scene\'s probe';
    const mode = probeMode(p), was = S.sheet && S.sheet.orig ? probeMode(S.sheet.orig.probe || {}) : mode;
    put($('tf-knots'), Object.entries(t.rig.knots).map(([set, k]) => row(set, `c${k} · over ${sg(t.signs[set].over)} · under ${sg(t.signs[set].under)}`, 'the tape set of the tracker, the knot it sits on (its label in the view), and the direction each tape reads along its lath')).join('') +
      // the probe knot: fixed or swivel (Ji, 19 Dec). The sheet says which; changed here, the checks and the fit start anew for it
      `<div class="wv-tf-row" title="fixed: the bolt holds the two laths against sliding and against turning. swivel: they cannot slide, and turn freely about the bolt."><span>probe</span><span class="v">${esc(pk)} · <select id="tf-probe" aria-label="how the probe knot is fastened"${S.busy ? ' disabled' : ''}>${[['fixed', 'fixed'], ['swivel', 'swivel'], ...(mode === 'free' || was === 'free' ? [['free', 'not fastened']] : [])].map(([v, w]) => `<option value="${v}"${v === mode ? ' selected' : ''}>${w}</option>`).join('')}</select></span></div>` +
      (was !== mode ? `<div class="readout">The sheet in the folder says ${was === 'free' ? 'not fastened' : was}. What is checked and fitted here is for a ${mode === 'free' ? 'probe knot that is not fastened' : mode + ' probe knot'}.</div>` : ''));
  }
  function renderChecks() {
    const t = S.test; if (!t) return; const c = S.ctx, list = c.list || (S.first ? S.first.list : []), replayed = !!c.list;
    const one = (k) => {
      const short = String(k.value ?? '').length <= 16, open = S.folds[k.id] ?? k.state === 'fail';
      return `<details class="wv-tf-ck" data-s="${k.state}" data-id="${esc(k.id)}"${open ? ' open' : ''}><summary><span class="mk" title="${SAID[k.state]}" aria-label="${SAID[k.state]}">${MARK[k.state]}</span><span class="t">${esc(k.title)}</span>${short ? `<span class="v">${esc(k.value)}</span>` : ''}</summary>` +
        `<div class="more">${short ? '' : `<p>${esc(k.value)}</p>`}${k.note ? `<p>${esc(k.note)}</p>` : ''}${k.way_out ? `<p>Way out: ${esc(k.way_out)}</p>` : ''}${short && !k.note && !k.way_out ? '<p>Nothing more to say.</p>' : ''}</div></details>`;
    };
    // what needs a look stands open in the list; the checks that passed are one line, which opens
    const pass = list.filter(k => k.state === 'ok'), rest = list.filter(k => k.state !== 'ok');
    put($('tf-checks'), rest.map(one).join('') + (pass.length ? `<details class="wv-tf-ck wv-tf-pass" data-s="ok" data-id="passed"${S.folds.passed ? ' open' : ''}><summary><span class="mk" aria-hidden="true">✓</span><span class="t">${pass.length} passed</span><span class="v">${rest.length ? '' : replayed ? 'all' : 'so far'}</span></summary><div class="in">${pass.map(one).join('')}</div></details>` : ''));
    const ro = $('tf-check-ro'), b = $('tf-check');
    b.disabled = !!S.busy; b.textContent = replayed ? 'Check again' : 'Check';
    if (S.busy === 'check') ro.textContent = progress();
    else ro.textContent = replayed ? '' : 'more checks need two replays';
  }
  const verdictNow = () => (S.ctx.verdict || (S.first && S.first.verdict) || { ok: true, fails: [] });
  function progress() {
    const p = S.prog || { done: 0, total: 0, running: 0 }, g = S.ctx.state, t = S.t0 ? ` · ${mins(Date.now() - S.t0)}` : '';
    if (S.stage === 'baseline') return `replay ${Math.min(p.done + 1, 2)} of 2${t}`;
    if (S.stage === 'search') { const P = WF.plan(S.test); return `generation ${g ? Math.min(g.cma.gen + 1, P.generations) : 0} of at most ${P.generations} · ${g ? g.log.length : 0} replays · best ${g ? g.best.J.toFixed(4) : '—'}${t}`; }
    if (S.stage === 'held') return `which values the test holds: ${S.heldDone || 0} of ${S.heldTotal || '…'} replays${t}`;
    return `starting${t}`;
  }
  function renderFit() {
    const t = S.test; if (!t) return; const c = S.ctx, v = verdictNow(), forced = !!t.fit.force;
    const fitB = $('tf-fit'), stop = $('tf-stop'), keep = $('tf-keep'), ro = $('tf-fit-ro');
    const done = !!c.docs, saved = !done && !!(c.state || c.res);
    fitB.textContent = S.confirm ? 'Search again' : done ? 'Fit again…' : saved ? 'Go on' : 'Fit';
    fitB.disabled = !!S.busy || (!v.ok && !forced);
    const nf = v.fails.length, failed = `${nf} check${nf === 1 ? '' : 's'} failed`;
    fitB.title = !v.ok && !forced ? `off while a check has failed (${nf}, open above)` : done ? 'a new search; this result is given up' : saved ? `the search goes on after generation ${c.state ? c.state.cma.gen : 0}` : 'the checks, then the search, then which values the test holds';
    stop.disabled = !S.busy; keep.hidden = !S.confirm;
    let line = '';
    if (S.busy === 'fit') line = progress();
    else if (S.confirm) line = 'This gives up the result below. Export the values first if they are to be kept.';
    else if (!v.ok && forced) line = `${failed}; the sheet says to fit all the same (fit.force)`;
    else if (!v.ok) line = `${failed}: no fit until ${nf === 1 ? 'it passes' : 'they pass'}`;
    else if (saved && c.state) line = `${S.from === 'folder' ? 'from the runs of the folder' : 'saved'}: generation ${c.state.cma.gen}, ${c.state.log.length} replays, best ${c.state.best.J.toFixed(4)}`;
    else if (done) line = `${S.from === 'folder' ? 'from the runs of the folder · ' : ''}${c.res.evaluations} replays in ${c.res.generations} generation${c.res.generations === 1 ? '' : 's'}${c.res.message ? ` · stopped: ${c.res.message}` : ''}`;
    ro.textContent = line;
    // the misfits: the scene's own values, and the fitted set
    const B = c.baseline ? c.baseline.base : null, F = c.H ? c.H.base : null, J = (r) => TF.objectiveOf(t, r), res = $('tf-result');
    if (!B && !F) put(res, '');
    else {
      const cols = [B && ['scene', B], F && ['fit', F]].filter(Boolean), cell = (f) => cols.map(([, r]) => `<td>${f(r)}</td>`).join('');
      const bend = cols.some(([, r]) => r.bend && !r.bend.none);
      put(res, `<table class="wv-tf-tab"><tr><th>misfit</th>${cols.map(([n]) => `<th>${n}</th>`).join('')}</tr>` +
        `<tr title="RMS over the points of the test / the peak force"><td>force</td>${cell((r) => pc(r.force.rel))}</tr><tr title="RMS / the largest measured slide range"><td>slides</td>${cell((r) => pc(r.slide.rel))}</tr>` +
        (bend ? `<tr title="RMS of the change of curvature / its largest measured range"><td>bending</td>${cell((r) => (r.bend && !r.bend.none ? pc(r.bend.rel) : '—'))}</tr>` : '') +
        `<tr title="force + ${t.fit.slide_weight} × slides${t.fit.bend_weight ? ` + ${t.fit.bend_weight} × bending` : ''}"><td>objective</td>${cell((r) => J(r).toFixed(4))}</tr>` +
        `<tr title="the same replay with twice the iterations a step differs by this much: two sets closer than that cannot be told apart"><td>replay's noise</td>${cols.map(([n]) => `<td>${n === 'scene' ? (c.baseline ? c.baseline.noise.toFixed(4) : '—') : (c.H && c.H.noise_at_set != null ? c.H.noise_at_set.toFixed(4) : '—')}</td>`).join('')}</tr></table>` +
        (c.H ? row('held by the test', Object.entries(c.H.held).filter(([, s]) => s !== 'not held').map(([k]) => NAMES[k] || k).join(', ') || 'no value', 'a value is held when changing it by a fifth moves the objective by more than twice the replay\'s noise, the larger of the two above') : ''));
    }
    const vals = $('tf-values'); vals.hidden = !c.res;
    if (c.res) {
      const P = WF.plan(t), sc0 = t.model.sc, cur = (k) => (TF.replay.PARAMS[k] ? TF.replay.PARAMS[k][0](sc0) : sc0.beam[k]), held = c.H ? c.H.held : {};
      put($('tf-values-b'), `<table class="wv-tf-tab"><tr><th>value</th><th>scene</th><th>fit</th><th>held</th></tr>` +
        Object.keys(P.box).map(k => `<tr><td>${esc(NAMES[k] || k)}</td><td>${num(cur(k))}</td><td>${num(c.res.best[k])}</td><td>${held[k] ? esc(held[k] === 'not held' ? 'no' : held[k]) : '—'}</td></tr>`).join('') + '</table>' +
        (Object.keys(P.fixed).filter(k => k !== 'beam_mode' && k !== 'rot_friction').length ? `<div class="readout">kept as set: ${Object.entries(P.fixed).filter(([k]) => k !== 'beam_mode' && k !== 'rot_friction').map(([k, x]) => `${NAMES[k] || k} ${num(x)}`).join(' · ')}</div>` : ''));
    }
    $('tf-export').disabled = !c.docs; $('tf-report').disabled = !!S.busy || !(c.H || c.baseline);
    $('tf-out').hidden = !(c.res || c.baseline);
  }
  function render() {
    const on = !!S.test; $('tf-on').hidden = !on;
    const sel = $('tf-sheet'); sel.hidden = S.sheets.length < 2;
    if (!sel.hidden && sel.dataset.sig !== S.sheets.map(s => s.name).join('|')) { sel.dataset.sig = S.sheets.map(s => s.name).join('|'); sel.innerHTML = S.sheets.map((s, i) => `<option value="${i}">${esc(s.name)}</option>`).join(''); }
    if (!sel.hidden) sel.value = String(Math.max(0, S.sheets.indexOf(S.sheet)));
    $('tf-open-l').classList.toggle('disabled', !!S.busy); inp.disabled = !!S.busy; sel.disabled = !!S.busy;
    renderTest(); if (on) { renderKnots(); renderChecks(); renderFit(); }
    if (sum) sum.textContent = S.test ? S.test.name : S.bundle ? S.bundle.name : '';
    monitor.dirty();
  }
  const tick = () => { if (S.busy === 'check') $('tf-check-ro').textContent = progress(); if (S.busy === 'fit') $('tf-fit-ro').textContent = progress(); };
  setInterval(() => { if (S.busy === 'check' || S.busy === 'fit') tick(); }, 1000);

  // ------------------------------------------------------------------------------------------------ what is kept
  const slim = (c) => ({ ...c, res: c.res ? { ...c.res, state: undefined } : undefined });
  function save() { if (!S.test) return; try { m.WS.storage.setItem(KEY + S.test.name, JSON.stringify({ sig: S.sig, ctx: slim(S.ctx) })); } catch (e) { console.warn('test fit: not saved', e); } }
  /** what the command-line fit (tools/testfit.mjs) left in the folder's runs/ and export/ for this sheet, as the panel keeps it */
  async function fromFolder(sh, test) {
    if (sh.orig) return {};                                          // the sheet was changed in the panel: the folder's runs belong to the sheet as it is in the file
    const tag = 'testfit' + sh.name.replace(/\.json$/i, '').replace(/^case/i, ''), rel = (f) => f.webkitRelativePath || '';
    const get = async (suffix) => { const f = S.picked.find(x => x.name === `${tag}_${suffix}.json` && /(^|\/)runs\//.test(rel(x))); if (!f) return null; try { return JSON.parse(await f.text()); } catch (e) { return null; } };
    const base = await get('base'), twice = await get('base_twice'), ck = await get('checks');
    if (!base || !twice || !base.run || !ck || !Array.isArray(ck.checks) || !ck.verdict) return {};
    const J = (r) => TF.objectiveOf(test, r), first = new Set(S.first.list.map(k => k.id));
    const c = { baseline: { base, twice, noise: Math.abs(J(base) - J(twice)), list: ck.checks.filter(k => !first.has(k.id)) }, list: ck.checks, verdict: ck.verdict };
    const st = await get('state'); if (!st || st.name !== test.name || !st.cma || !Array.isArray(st.log)) return c;
    c.state = st;
    const sum = await get('summary'), fin = await get('final'); if (!sum || !sum.best || !sum.held || !fin || !fin.run) return c;
    const f2 = await get('final_twice');
    c.res = { best: sum.best, message: sum.message || st.message || '', generations: st.cma.gen, evaluations: st.log.length };
    c.H = { base: fin, J0: J(fin), held: sum.held, sens: sum.sens || {}, ...(f2 && f2.run ? { twice: f2, noise_at_set: Math.abs(J(fin) - J(f2)) } : {}) };
    const cf = S.picked.find(x => x.name.startsWith(test.name + '.') && /\.calibration\.json$/i.test(x.name) && /(^|\/)export\//.test(rel(x)));
    if (cf) { try { const cal = JSON.parse(await cf.text()); if (cal.format === 'weave-calibration') c.docs = { name: cf.name.replace(/\.calibration\.json$/i, ''), mode: cal.mode, calibration: cal, summary: sum }; } catch (e) { /* no values file */ } }
    return c;
  }
  const rank = (c) => (c.docs ? 4 : c.res ? 3 : c.state ? 2 : c.baseline ? 1 : 0);
  function restore() { try { const j = JSON.parse(m.WS.storage.getItem(KEY + S.test.name) || 'null'); return j && j.sig === S.sig && j.ctx ? j.ctx : {}; } catch (e) { return {}; } }

  // ------------------------------------------------------------------------------------------------ opening
  async function openFiles(list) {
    const files = [...list]; if (!files.length) return;
    say('');
    try {
      const bf = files.length <= 3 ? files.find(f => /\.test\.json$/i.test(f.name)) : null;
      if (bf) { await openBundle(JSON.parse(await bf.text())); return; }
      const sheets = await findSheets(files);
      if (!sheets.length) { say('No sheet among these files: a test has a case.json that names its scene and its lattice.', true); return; }
      S.picked = files; S.sheets = sheets; await useSheet(sheets[0]);
    } catch (e) { console.error(e); say(String(e.message || e), true); render(); }
  }
  async function useSheet(sh) {
    const j = sh.json, pick = (k, must) => {
      if (!j[k]) { if (must) throw new Error(`${sh.name} does not name its ${k}`); return null; }
      const want = base(j[k]), hits = S.picked.filter(f => f.name === want), f = hits.find(x => /(^|\/)data\//.test(x.webkitRelativePath || '')) || hits[0];
      if (!f && must) throw new Error(`${sh.name} names ${want}, which is not among the opened files`);
      return f || null;
    };
    const fs = { scene: pick('scene', true), mesh: pick('mesh', true), utm: pick('utm', false), slides: pick('slides', false) };
    const scene = JSON.parse(await fs.scene.text()), mesh = new Uint8Array(await fs.mesh.arrayBuffer()), utm = fs.utm ? await fs.utm.text() : null, slides = fs.slides ? await fs.slides.text() : null;
    const files = { sheet: j, scene, mesh, utm, slides }, test = TF.prepare(files);
    const un = test.model.sc.units; if (un.length !== 'm' || un.force !== 'N') throw new Error(`the scene of this test is in ${un.length} and ${un.force}: the test fit reads scenes in m and N for now`);
    S.sheet = sh; S.files = files; S.test = test; S.bundle = null; S.confirm = false;
    S.names = { utm: fs.utm ? fs.utm.name : '', slides: fs.slides ? fs.slides.name : '', mesh: fs.mesh.name };
    S.sig = hash(sh.text) + ':' + [fs.scene, fs.mesh, fs.utm, fs.slides].map(f => (f ? f.size : 0)).join(':');
    S.first = WF.firstChecks(test);
    // what this browser kept of the test, or what a command-line fit left in the folder when that went further
    const own = restore(), left = await fromFolder(sh, test).catch(() => ({}));
    S.ctx = rank(left) > rank(own) ? left : own; S.from = S.ctx === left && rank(left) ? 'folder' : rank(own) ? 'browser' : '';
    if (!utm) say('This test has no UTM record: there is no force to fit.', true); else if (!slides) say('This test has no slip file: the fit follows the force alone.', true);
    render();
    await show(S.ctx.res && S.ctx.docs ? 'fit' : 'scene');
  }
  /** the test in the view: its scene (with the fitted values for 'fit') and lattice, relaxed, the rope tied; Run plays it */
  async function show(which) {
    const t = S.test; if (!t) return;
    const c = S.ctx, fit = which === 'fit' && c.res, values = fit ? c.res.best : t.rigValues, shown = fit && c.H ? c.H.base : c.baseline ? c.baseline.base : null;
    const b = { format: 'weave-test-play', name: t.name, scene: TF.sceneWith(t, values), mesh: { name: S.names.mesh || t.sheet.mesh, bytes: S.files.mesh },
      utm: S.files.utm ? { name: S.names.utm, text: TF.data.thinUTM(S.files.utm, 10) } : null, rig: t.rig, replay: t.replay, run: shown ? { d: shown.run.d, f: shown.run.f } : null };
    await arm(b, 1); S.shownValues = fit ? 'fit' : 'scene';
  }
  async function arm(b, speed) {
    const was = S.busy; if (!was) S.busy = 'open'; render();
    try { const T = await live.open({ A, root }, b, { speed }); S.live = T; const on = T.onPoint; T.onPoint = (p) => { on(p); monitor.dirty(); }; }
    catch (e) { console.error(e); app.status('test: ' + (e.message || e), 'warn'); }
    finally { if (!was) S.busy = null; render(); }
  }
  /** Replay (play bar, after Reset): the test from its start in the view, with the fitted values when there is a fit, then Run */
  async function replay() {
    if (S.busy === 'open' || (!S.test && !S.bundle)) return;
    const run = $('btn-run'), t0 = Date.now();
    if (A.running) { run.click(); while (A.running && Date.now() - t0 < 10000) await new Promise(r => setTimeout(r, 50)); }
    if (S.test) await show(S.ctx.res ? 'fit' : 'scene'); else await arm(S.bundle, 1);
    if (!A.test || A.test.state !== 'ready') return;
    showReplay(); monitor.open(); run.click();
  }
  S.replay = replay;
  async function openBundle(b, speed = 1) {
    if (!b || b.format !== 'weave-test-play') throw new Error('not a test to play (format weave-test-play)');
    S.bundle = b; S.test = null; S.files = null; S.sheets = []; S.sheet = null; S.ctx = {}; S.first = null; S.confirm = false; render();
    await arm(b, speed);
  }

  // ------------------------------------------------------------------------------------------------ check, fit, stop
  async function sources() { if (S.app == null) { try { S.app = (await (await fetch(new URL('../sources.json', import.meta.url))).json()).simulate || null; } catch (e) { S.app = null; } } return S.app; }
  async function go(upto) {
    const t = S.test, c = S.ctx; if (!t || S.busy) return;
    if (upto === 'fit' && c.docs) { c.state = c.res = c.H = c.docs = undefined; }       // a new search (asked for by "Search again")
    S.from = 'browser'; S.busy = upto === 'fit' ? 'fit' : 'check'; S.confirm = false; S.t0 = Date.now(); S.stage = upto === 'fit' && c.baseline ? 'search' : 'baseline'; S.prog = null; S.heldDone = 0; S.heldTotal = 0; say('');
    let mark = 0;
    const pool = S.pool = makePool(S.files, { onReplay: (p) => { S.prog = p; if (S.stage === 'held') S.heldDone = p.done - mark; tick(); } });
    const evalBatch = (jobs) => { if (jobs.some(j => j.tag === 'final')) { S.stage = 'held'; mark = pool.progress().done; S.heldTotal = jobs.length; } return pool.evalBatch(jobs); };
    render();
    try {
      const out = await WF.run(t, { evalBatch, upto: upto === 'fit' ? 'fit' : 'checks', have: upto === 'fit' ? c.baseline || null : null, state: c.state || null, res: c.res || null, app: await sources(),
        on: (ev, d) => {
          if (ev === 'baseline') { c.baseline = { base: d.base, twice: d.twice, noise: d.noise, list: d.list }; S.stage = 'search'; }
          if (ev === 'checks') { c.list = d.replayed ? d.list : undefined; c.verdict = d.verdict; }
          if (ev === 'generation') c.state = d.state;
          if (ev === 'stopped') { c.res = { ...d.res, state: undefined }; S.stage = 'held'; }
          if (ev === 'held') c.H = d.H;
          if (ev === 'done') c.docs = d.docs;
          save(); showReplay(); render();
        } });
      if (upto === 'fit') app.status(out.ok ? `${t.name}: fitted · ${WF.misfitLine(out.H.base)}. Replay, on the play bar, plays it with these values.` : `${t.name}: no fit, ${out.why.length} check${out.why.length === 1 ? '' : 's'} failed (Test › checks)`, out.ok ? '' : 'warn');
      else app.status(`${t.name}: checks done${out.ok ? '' : ` · ${out.why.length} failed (Test › checks)`}`, out.ok ? '' : 'warn');
    } catch (e) {
      if (e.message === STOPPED) say(upto === 'fit' && c.state ? `Stopped. The search keeps generation ${c.state.cma.gen}; Go on continues from there.` : 'Stopped.');
      else { console.error(e); say(String(e.message || e), true); }
    } finally { pool.stop(); S.pool = null; S.busy = null; S.stage = null; save(); render(); if (S.ctx.baseline) monitor.open(); }
  }
  /** the report of the test as one page (shared/testfit/report.js), with the pictures of the knots when the test was played in the view */
  async function report() {
    const t = S.test, c = S.ctx; if (!t || S.busy || !(c.H || c.baseline)) return;
    const fitted = !!(c.res && c.H), want = fitted ? 'fit' : 'scene', T = A.test, P = WF.plan(t);
    // the pictures: from the whole states a played test keeps (at rest, at every turn, at the end), when it was played with the values of the report
    let pictures = null, why = '';
    const played = T && T.states && T.states.length > 1 && S.shownValues === want && T.states[0].X.length === A.model.st.X.length;
    if (!played) why = 'no pictures of the knots yet: Replay (play bar) plays the test in the view, then export again';
    else if (A.running) why = 'no pictures of the knots: the test is still playing';
    else {
      const [{ knotPictures }] = await Promise.all([import('../shared/testfit/shots.js'), document.fonts && document.fonts.load ? document.fonts.load('600 15px "IBM Plex Sans"').catch(() => 0) : 0]);
      const whole = T.state === 'played';
      pictures = await knotPictures(A, { rig: t.rig, states: T.states, run: T.run, signs: t.signs, name: t.name });
      pictures.from = `the test as it was played in the view with ${fitted ? 'the fitted values' : 'the scene\'s own values'}${whole ? '' : ', as far as it had come'}`;
      pictures.section_mm = 1e3 * t.model.sc.section.height;
    }
    const { reportPage } = await import('../shared/testfit/report.js');
    const html = reportPage(t, { base: c.baseline ? c.baseline.base : null, fit: fitted ? c.H.base : null, twice: fitted ? c.H.twice || null : null, noise: c.baseline ? c.baseline.noise : NaN, noiseAt: fitted ? c.H.noise_at_set ?? NaN : NaN,
      best: fitted ? c.res.best : null, box: Object.keys(P.box), fixed: P.fixed, held: fitted ? c.H.held : null, sens: fitted ? c.H.sens : null, log: c.state ? c.state.log : null, message: c.res ? c.res.message : '', pictures, made: new Date().toISOString().slice(0, 10) });
    const name = `${String(t.name).replace(/[^\w.-]+/g, '_')}.report.html`, a = document.createElement('a'), url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    a.href = url; a.download = name; root.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
    S.lastReport = { name, html, pictures: !!pictures };
    app.status(`${name} saved${pictures ? ' · with the pictures of the knots; a click on a picture in the page saves it' : ` · ${why}`}`, pictures ? '' : 'warn');
  }
  /** the Monitor's "replay": the latest replay of the panel (the fitted set, else the scene's own values) */
  function showReplay() {
    const c = S.ctx, r = c.H ? c.H.base : c.baseline ? c.baseline.base : null; if (!r) return;
    A.replay = { d: r.run.d, f: r.run.f }; if (A.monitor && A.monitor.drawProbe) A.monitor.drawProbe();
  }

  inp.addEventListener('change', () => { const l = inp.files; openFiles(l).finally(() => { inp.value = ''; }); });
  $('tf-sheet').addEventListener('change', (e) => { const sh = S.sheets[+e.target.value]; if (sh && sh !== S.sheet && !S.busy) useSheet(sh).catch((err) => { console.error(err); say(String(err.message || err), true); render(); }); });
  $('tf-knots').addEventListener('change', (e) => { if (e.target && e.target.id === 'tf-probe') setProbe(e.target.value); });
  $('tf-check').addEventListener('click', () => go('checks'));
  $('tf-fit').addEventListener('click', () => { if (S.ctx.docs && !S.confirm) { S.confirm = true; render(); return; } go('fit'); });
  $('tf-keep').addEventListener('click', () => { S.confirm = false; render(); });
  $('tf-stop').addEventListener('click', () => { if (S.pool) S.pool.stop(); });
  $('tf-report').addEventListener('click', () => report().catch((err) => { console.error(err); say(String(err.message || err), true); }));
  $('tf-export').addEventListener('click', () => {
    const d = S.ctx.docs; if (!d) return;
    const doc = { ...d.calibration, fit: { ...d.calibration.fit, log: S.ctx.state ? S.ctx.state.log : undefined } };
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 1)], { type: 'application/json' }));
    a.href = url; a.download = `${d.name}.calibration.json`; root.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    app.status(`${d.name}.calibration.json saved · another scene takes it through the File menu, Open values…`);
  });
  // File menu, Open values…: a values file onto the scene in the view (the step to another weave of the same laths)
  $('tf-values-file').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f || !A.scene) return;
    try {
      const cal = JSON.parse(await f.text()); if (!cal || cal.format !== 'weave-calibration' || !cal.values) throw new Error(`${f.name} is not a values file (format weave-calibration)`);
      const sc = app.Scene.fromJSON(A.scene.toJSON(), A.sceneName); TF.replay.applyValues(sc, cal.values);
      const notes = [], s0 = cal.section || {}, s1 = sc.section;
      if (s0.width != null && (Math.abs(s0.width - s1.width) > 1e-9 || Math.abs(s0.height - s1.height) > 1e-9)) notes.push(`its laths were ${num(s0.width)} × ${num(s0.height)}, these are ${num(s1.width)} × ${num(s1.height)}`);
      if (cal.units && (cal.units.length !== sc.units.length || cal.units.force !== sc.units.force)) notes.push(`it was made in ${cal.units.length} and ${cal.units.force}`);
      if (cal.solver && cal.solver.subdivisions != null && sc.weave.subdivisions !== cal.solver.subdivisions) notes.push(`it was made with ${cal.solver.subdivisions} subdivisions, this scene has ${sc.weave.subdivisions}: contact strength and stick strength may not carry over`);
      app.setScene(sc, A.meshBytes, A.meshName);
      app.status(`values of ${cal.name} are on this scene${notes.length ? ' · mind: ' + notes.join('; ') : ''}`, notes.length ? 'warn' : '');
    } catch (err) { console.error(err); app.status('Open values: ' + (err.message || err), 'warn'); }
  });

  // ------------------------------------------------------------------------------------------------ the Monitor
  const monitor = mountMonitor(m, S);
  render();
  return (A.testfit = { S, report, openFiles, openBundle, check: () => go('checks'), fit: () => go('fit'), render, monitor });   // console and tests: weavesim's A.testfit
}

/** Monitor › Test: a chart for each lath of each tracked knot (slides or bending), and the objective of every replay.
 *  One meaning of the marks in every chart, as in Probe · UTM: dots = measured, the first line = the replay, the
 *  second = live. */
function mountMonitor(m, S) {
  const A = m.WS.app.A, root = m.root, $ = (id) => root.getElementById(id), after = $('mon-probe');
  if (!after) return { dirty() {} };
  const sec = document.createElement('details'); sec.className = 'sec mon'; sec.id = 'mon-testfit';
  sec.innerHTML = `<summary><span class="chev"></span><h2>Test</h2><span class="sum" id="sum-mon-testfit"></span></summary>
    <div class="body">
      <div class="row buttons mon-foot"><label for="tf-what" class="lbl">knots</label><select id="tf-what" title="what the charts of the tracked knots show"><option value="slide">slides [mm]</option><option value="bend">bending, change from rest [1/m]</option></select>
        <span class="spacer"></span><button type="button" class="info" aria-label="About this" data-tip="${esc(TIPS.mon)}">i</button></div>
      <div class="lgd" id="tf-lgd"></div>
      <div class="cards" id="tf-cards"></div>
      <div class="readout" id="tf-mon-empty"></div>
      <figure class="card" id="tf-card-search" hidden><figcaption class="card-head"><span class="card-title">Search: objective of every replay</span></figcaption><div class="lgd" id="tf-lgd-search"></div>
        <canvas id="tf-chart-search" class="cv" tabindex="0" aria-label="the objective of every replay of the search"></canvas></figure>
    </div>`;
  after.after(sec);
  const cssv = (n) => getComputedStyle(m.WS.host).getPropertyValue(n).trim();
  const legend = (el, items) => { const sig = JSON.stringify(items); if (el.__sig === sig) return; el.__sig = sig; el.replaceChildren(...items.map((it) => { const s = document.createElement('span'); s.className = 'k' + (it.dot ? ' dot' : ''); s.style.setProperty('--c', it.c); s.textContent = it.t; return s; })); };
  const cards = $('tf-cards'), what = $('tf-what'); let pending = false, geo = {};

  /** the series: of the test with the replay shown, and of what is played in the view */
  function data() {
    const t = S.test, b = S.bundle, c = S.ctx, live = S.live && S.live.run && S.live.run.d.length > 1 ? S.live.run : null;
    if (t) { const r = c.H ? c.H.base : c.baseline ? c.baseline.base : null; return { rep: TF.series(t, r ? r.run : null), live: live ? TF.series(t, live) : null, name: t.name }; }
    if (b) { const pseudo = { replay: b.replay, rig: b.rig, signs: b.signs || {}, utm: null, slides: null }; return { rep: b.series || TF.series(pseudo, b.run && b.run.knots ? b.run : null), live: live ? TF.series(pseudo, live) : null, name: b.name }; }
    return null;
  }
  function draw() {
    pending = false; if (!sec.open) return;
    const D = data(), cT = cssv('--fg'), cR = cssv('--s1'), cL = cssv('--s2'), dim = cssv('--dim'), empty = $('tf-mon-empty');
    $('sum-mon-testfit').textContent = D ? D.name : '';
    const names = D ? Object.keys(D.rep.knots) : [];
    empty.textContent = !D ? 'no test yet: open one in Test' : !names.length ? 'this test tracks no knot' : '';
    what.disabled = !names.length;
    const kind = what.value, list = names.flatMap(n => ['over', 'under'].map(l => ({ n, l, key: kind === 'bend' ? 'bend_' + l : l })));
    const sig = list.map(x => `${x.n}.${x.l}`).join('|');
    if (cards.dataset.sig !== sig) {
      cards.dataset.sig = sig; geo = {};
      cards.innerHTML = list.map((x, i) => `<figure class="card"><figcaption class="card-head"><span class="card-title">${esc(x.n)} · c${esc(D.rep.knots[x.n].knot)} ${x.l}</span><span class="card-unit"></span></figcaption><canvas class="cv" data-i="${i}" tabindex="0" aria-label="${esc(x.n)}, ${x.l} lath"></canvas></figure>`).join('');
      for (const cv of cards.querySelectorAll('canvas')) { watchCanvas(cv, schedule); cv.addEventListener('pointermove', hover); cv.addEventListener('pointerleave', () => { if (S.hover) { S.hover = null; if (A.monitor && A.monitor.tipHide) A.monitor.tipHide(); schedule(); } }); }
    }
    const keys = []; let anyT = false, anyR = false, anyL = false;
    list.forEach((x, i) => {
      const cv = cards.querySelector(`canvas[data-i="${i}"]`), e = D.rep.knots[x.n][x.key], le = D.live ? D.live.knots[x.n][x.key] : null, X = D.rep.d.map((_, k) => k), series = [];
      if (e.test && e.test.some(Number.isFinite)) { series.push({ x: X, y: e.test, color: cT, dots: true, r: 1.6, name: 'tapes' }); anyT = true; }
      if (e.model && e.model.some((v, k) => k > 0 && Number.isFinite(v))) { series.push({ x: X, y: e.model, color: cR, width: 1.8, name: 'replay' }); anyR = true; }
      if (le && le.model) { const n = S.live.run.d.length; series.push({ x: X.slice(0, n), y: le.model.slice(0, n), color: cL, width: 1.8, name: 'live' }); anyL = true; }
      cv.parentElement.querySelector('.card-unit').textContent = kind === 'bend' ? '[1/m]' : '[mm]';
      const h = S.hover && S.hover.i === i ? S.hover : null;
      geo[i] = { g: drawPlot(cv, { series, L: 42, vlines: D.rep.turns.map(k => ({ x: k, color: cssv('--border') })), xmin: 0, xmax: D.rep.n, crosshair: S.hover ? S.hover.k : undefined,
        marks: h ? series.filter(s => Number.isFinite(s.y[h.k])).map(s => ({ x: h.k, y: s.y[h.k], color: s.color })) : [], xlabel: i === list.length - 1 ? 'step of the test' : undefined, empty: 'nothing read here' }), series, x, D };
    });
    if (anyT) keys.push({ t: 'tapes', c: cT, dot: true }); if (anyR) keys.push({ t: 'replay', c: cR }); if (anyL) keys.push({ t: 'live', c: cL });
    legend($('tf-lgd'), keys);
    // the search
    const st = S.ctx.state, card = $('tf-card-search'); card.hidden = !st;
    if (st) {
      const J = st.log.map(e => e.J), xs = J.map((_, i) => i + 1), best = []; let bst = Infinity; for (const v of J) { bst = Math.min(bst, v); best.push(bst); }
      legend($('tf-lgd-search'), [{ t: 'each replay', c: dim, dot: true }, { t: 'best so far', c: cR }]);
      drawPlot($('tf-chart-search'), { series: [{ x: xs, y: J, color: dim, dots: true, r: 2, name: 'each replay' }, { x: xs, y: best, color: cR, width: 1.8, name: 'best so far' }], L: 42, xlabel: 'replay, in the order they ran', xmin: 0.5, xmax: Math.max(2, J.length) + 0.5 });
    }
  }
  function hover(e) {
    const cv = e.currentTarget, i = +cv.dataset.i, G = geo[i]; if (!G || !G.g || !G.g.X) return;
    const r = cv.getBoundingClientRect(), px = e.clientX - r.left, D = G.D, n = D.rep.n;
    let k = 0, bd = Infinity; for (let j = 0; j <= n; j++) { const d = Math.abs(G.g.X(j) - px); if (d < bd) { bd = d; k = j; } }
    S.hover = { i, k }; schedule();
    if (A.monitor && A.monitor.tipShow) {
      const unit = what.value === 'bend' ? '1/m' : 'mm', f = (v) => (Number.isFinite(v) ? v.toFixed(2) : '—');
      const where = k === 0 ? 'at rest, before the load' : `cycle ${D.rep.cycle[k] + 1}, ${D.rep.branch[k] === 'load' ? 'loading' : 'unloading'}, travel ${Math.round(D.rep.d[k])} mm`;
      A.monitor.tipShow({ x: e.clientX, y: e.clientY }, `${G.x.n} ${G.x.l} · step ${k} · ${where}`, G.series.filter(s => k < s.y.length).map(s => ({ value: f(s.y[k]), label: `${s.name} [${unit}]`, color: s.color })));
    }
  }
  const schedule = () => { if (pending) return; pending = true; requestAnimationFrame(draw); };
  sec.addEventListener('toggle', schedule); what.addEventListener('change', () => { S.what = what.value; schedule(); });
  if (typeof ResizeObserver === 'function') new ResizeObserver(schedule).observe(sec);
  if (m.WS.darkQuery && m.WS.darkQuery.addEventListener) m.WS.darkQuery.addEventListener('change', () => setTimeout(schedule, 50));
  return { dirty: schedule, open: () => { if (A.monitor && A.monitor.openGroup) A.monitor.openGroup('mon-testfit'); else sec.open = true; schedule(); requestAnimationFrame(() => sec.scrollIntoView({ block: 'nearest' })); } };
}

/** weave/?test=<name>#simulate: the test to play examples/tests/<name>.test.json, through the panel (speed: &speed=4) */
export async function fromAddress(m, panel) {
  const q = new URLSearchParams(m.WS.search || ''), name = q.get('test'); if (!name) return;
  if (!/^[\w.-]+$/.test(name)) throw new Error('test: a name of letters, digits, dot, dash');
  const A = m.WS.app.A, t0 = Date.now(); while (!(A.model && !A.busy)) { if (Date.now() - t0 > 60000) throw new Error('Simulate did not start'); await new Promise(r => setTimeout(r, 50)); }
  const r = await fetch(new URL(`../examples/tests/${name}.test.json`, import.meta.url)); if (!r.ok) throw new Error(`no test to play at examples/tests/${name}.test.json`);
  await panel.openBundle(await r.json(), Math.max(1, +(q.get('speed') || 1)));
}
