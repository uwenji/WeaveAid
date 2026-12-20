// Test fit · the report of a fit as one page (Ji, 19 Dec 2026: "an export report like the template of
// PETG_S26_fit_20261219.html … only topics 1 to 6 … export the screenshot image of the intersection").
//
//   const html = reportPage(test, R)        DOM-free: it runs in the page, in a worker and in Node
//
// test: what index.js · prepare gives. R, all but one of base and fit may be missing:
//   base, fit      replays (index.js · evaluate) with the scene's own values, and with the fitted set
//   twice          the fitted set replayed with twice the iterations a step (workflow.js · held)
//   noise, noiseAt the replay's noise with the scene's values, and at the fitted set
//   best, box, fixed   the fitted values, the names of those that were fitted, the values kept as set (workflow.js · plan)
//   held, sens     does the test hold each value, and the objective when it is changed by a fifth
//   log, message   every replay of the search ({gen, values, J, force_rel, slide_rel, bend_rel}), and why it stopped
//   pictures       shots.js · knotPictures, or null · made: the date
// The page carries everything it shows: the graphs are drawn in it, the pictures are inside it. Its six sections are those
// of the S26 page of 19 Dec: force, slides, bending, the knots as the model has them, the values, what the graphs say.
// The last one is written by rule from the numbers; it compares and does not explain.
import * as TF from './index.js';

const fin = Number.isFinite, esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const f1 = (v, d = 1) => (fin(v) ? v.toFixed(d) : '—'), pc = (v, d = 1) => (fin(v) ? `${(100 * v).toFixed(d)} %` : '—');
const mean = (a) => { const b = a.filter(fin); return b.length ? b.reduce((x, y) => x + y, 0) / b.length : NaN; };
const range = (a, d = 1) => { const b = a.filter(fin); if (!b.length) return '—'; const lo = Math.min(...b), hi = Math.max(...b); return lo.toFixed(d) === hi.toFixed(d) ? lo.toFixed(d) : `${lo.toFixed(d)} to ${hi.toFixed(d)}`; };
function ticks(lo, hi, n = 5) { const span = hi - lo || 1, raw = span / n, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p, st = (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p; const out = []; for (let v = Math.ceil(lo / st - 1e-9) * st; v <= hi + 1e-9; v += st) out.push(+v.toFixed(10)); return out; }

/** a line chart on a shared x. series: [{name, short, cls, ys, dash, dots}] · marks: [{x}] */
function lc({ w = 900, h = 300, xs, series, xdom, xlab, ylab, xt = null, marks = [], unit = '', xfmt = (v) => v, tip = null, zero = true, labels = true }) {
  const big = w > 500, fs = big ? 12 : 10.5, m = { l: big ? 46 : 38, r: labels ? (big ? 96 : 64) : 12, t: 22, b: big ? 40 : 36 }, pw = w - m.l - m.r, ph = h - m.t - m.b;
  let lo = Infinity, hi = -Infinity; for (const s of series) for (const v of s.ys) if (fin(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  if (!fin(lo)) { lo = 0; hi = 1; } if (zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); } { const pad = (hi - lo) * 0.06 || 0.5; lo -= lo < 0 || !zero ? pad : 0; hi += pad; }
  const ty = ticks(lo, hi, big ? 6 : 4); lo = Math.min(lo, ty[0]); hi = Math.max(hi, ty[ty.length - 1]);
  const X = (x) => m.l + pw * (x - xdom[0]) / (xdom[1] - xdom[0]), Y = (v) => m.t + ph * (1 - (v - lo) / (hi - lo));
  let g = '';
  for (const v of ty) g += `<line class="grid" x1="${m.l}" x2="${w - m.r}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="tk" x="${m.l - 6}" y="${(Y(v) + 3.5).toFixed(1)}" text-anchor="end" font-size="${fs}">${+v.toFixed(3)}</text>`;
  for (const v of xt || ticks(xdom[0], xdom[1], big ? 6 : 3)) g += `<text class="tk" x="${X(v).toFixed(1)}" y="${h - m.b + 14}" text-anchor="middle" font-size="${fs}">${xfmt(v)}</text>`;
  if (zero) g += `<line class="zero" x1="${m.l}" x2="${w - m.r}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}"/>`;
  for (const k of marks) g += `<line class="mark" x1="${X(k.x).toFixed(1)}" x2="${X(k.x).toFixed(1)}" y1="${m.t}" y2="${m.t + ph}"/>`;
  g += `<text class="tk" x="${m.l + pw / 2}" y="${h - 4}" text-anchor="middle" font-size="${fs}">${esc(xlab)}</text><text class="tk" x="4" y="${fs + 1}" font-size="${fs}">${esc(ylab)}</text>`;
  const ends = [];
  for (const s of series) {
    let d = '', pen = false, last = null;
    s.ys.forEach((v, i) => { if (!fin(v)) { pen = false; return; } d += `${pen ? 'L' : 'M'}${X(xs[i]).toFixed(1)} ${Y(v).toFixed(1)}`; pen = true; last = i; });
    if (s.dots) s.ys.forEach((v, i) => { if (fin(v)) g += `<circle class="dot ${s.cls}" cx="${X(xs[i]).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="${big ? 2.6 : 2.2}"/>`; }); else g += `<path class="ln ${s.cls}${s.dash ? ' ret' : ''}" d="${d}"/>`;
    if (last != null) ends.push({ y: Y(s.ys[last]), s });
  }
  for (const s of series) s.ys.forEach((v, i) => { if (fin(v)) g += `<circle class="hit" cx="${X(xs[i]).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="5"><title>${esc(s.name)} · ${esc(tip ? tip(i) : xfmt(xs[i]))} · ${v.toFixed(2)} ${esc(unit)}</title></circle>`; });
  if (labels) { ends.sort((a, b) => a.y - b.y); for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13; for (const e of ends) g += `<text class="lb2" x="${w - m.r + 6}" y="${(e.y + 4).toFixed(1)}" font-size="${fs}">${esc(e.s.short || e.s.name)}</text>`; }
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img">${g}</svg>`;
}
/** y against an x that goes back and forth. series: [{name, cls, dash, thin, dots, pts: [[x, y, title]]}] */
function xy({ w = 900, h = 340, series, xlab, ylab, xdom, unit = '' }) {
  const big = w > 500, fs = big ? 12 : 10.5, m = { l: big ? 46 : 38, r: 14, t: 22, b: big ? 40 : 36 }, pw = w - m.l - m.r, ph = h - m.t - m.b;
  let lo = 0, hi = 0; for (const s of series) for (const [, y] of s.pts) if (fin(y)) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
  const pad = (hi - lo) * 0.06 || 0.5; lo -= pad; hi += pad; const ty = ticks(lo, hi, big ? 6 : 4); lo = Math.min(lo, ty[0]); hi = Math.max(hi, ty[ty.length - 1]);
  const X = (x) => m.l + pw * (x - xdom[0]) / (xdom[1] - xdom[0]), Y = (v) => m.t + ph * (1 - (v - lo) / (hi - lo));
  let g = '';
  for (const v of ty) g += `<line class="grid" x1="${m.l}" x2="${w - m.r}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="tk" x="${m.l - 6}" y="${(Y(v) + 3.5).toFixed(1)}" text-anchor="end" font-size="${fs}">${+v.toFixed(3)}</text>`;
  for (const v of ticks(xdom[0], xdom[1], big ? 5 : 4)) g += `<text class="tk" x="${X(v).toFixed(1)}" y="${h - m.b + 14}" text-anchor="middle" font-size="${fs}">${v}</text>`;
  g += `<line class="zero" x1="${m.l}" x2="${w - m.r}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}"/><text class="tk" x="${m.l + pw / 2}" y="${h - 4}" text-anchor="middle" font-size="${fs}">${esc(xlab)}</text><text class="tk" x="4" y="${fs + 1}" font-size="${fs}">${esc(ylab)}</text>`;
  for (const s of series) {
    let d = '', pen = false; for (const [x, y] of s.pts) { if (!fin(y)) { pen = false; continue; } d += `${pen ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(y).toFixed(1)}`; pen = true; }
    g += `<path class="ln ${s.cls}${s.dash ? ' ret' : ''}"${s.thin ? ' style="stroke-width:1.2"' : ''} d="${d}"/>`;
    if (s.dots && big) for (const [x, y, t] of s.pts) if (fin(y)) g += `<circle class="hit" cx="${X(x).toFixed(1)}" cy="${Y(y).toFixed(1)}" r="5"><title>${esc(s.name)} · ${esc(t || '')} · ${y.toFixed(1)} ${esc(unit)}</title></circle>`;
  }
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img">${g}</svg>`;
}

const CSS = `
:root { --canvas:#f6f6f5; --panel:#fbfbfa; --panel-2:#f0f0ee; --border:#dcdcd9; --fg:#212324; --dim:#70737a; --accent:#2973c7; --c1:#257de0; --warn:#c26a1c; --ok:#2f8a4a; --tone:#828282; }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { --canvas:#1d1f22; --panel:#26282c; --panel-2:#2e3135; --border:#3a3d42; --fg:#e4e5e3; --dim:#9a9ea6; --accent:#6aa6e8; --c1:#338ced; --warn:#e3924a; --ok:#6cc083; --tone:#939393; } }
:root[data-theme="dark"] { --canvas:#1d1f22; --panel:#26282c; --panel-2:#2e3135; --border:#3a3d42; --fg:#e4e5e3; --dim:#9a9ea6; --accent:#6aa6e8; --c1:#338ced; --warn:#e3924a; --ok:#6cc083; --tone:#939393; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--canvas); color: var(--fg); font: 400 15px/1.55 'IBM Plex Sans', system-ui, sans-serif; }
main { max-width: 1000px; margin: 0 auto; padding: 28px 16px 64px; }
h1 { font-size: 26px; line-height: 1.2; margin: 0 0 4px; font-weight: 600; overflow-wrap: anywhere; } h2 { font-size: 19px; margin: 36px 0 10px; font-weight: 600; padding-top: 18px; border-top: 1px solid var(--border); } h3 { font-size: 15px; margin: 18px 0 8px; font-weight: 600; } .card h3 { margin-top: 0; }
p, li { max-width: 74ch; overflow-wrap: anywhere; } .cap { color: var(--dim); font-size: 13px; } .sub { color: var(--dim); font-size: 13.5px; margin: 0 0 18px; }
code, .num { font-family: 'IBM Plex Mono', ui-monospace, monospace; font-size: 0.9em; } code { background: var(--panel-2); padding: 1px 5px; border-radius: 4px; overflow-wrap: anywhere; } .num { text-align: right; white-space: nowrap; }
.card { background: var(--panel); border: 1px solid var(--border); border-radius: 8px; padding: 14px 16px; margin: 12px 0; }
.g2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 18px; align-items: start; } .g4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px 12px; margin-bottom: 10px; } @media (max-width: 760px) { .g4 { grid-template-columns: repeat(2, minmax(0, 1fr)); } .g2 { grid-template-columns: minmax(0, 1fr); } } .g2 > *, .g4 > * { min-width: 0; }
.narrow { display: none; } @media (max-width: 760px) { .wide { display: none; } .narrow { display: block; } }
svg { display: block; height: auto; } .grid { stroke: var(--border); stroke-width: 1; } .zero { stroke: var(--dim); stroke-width: 1; } .mark { stroke: var(--dim); stroke-width: 1; stroke-dasharray: 2 4; } .tk { fill: var(--dim); font-family: 'IBM Plex Sans', sans-serif; }
.ln { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; } .ln.ret { stroke-dasharray: 5 4; } .ln.ink { stroke: var(--fg); } .ln.c1 { stroke: var(--c1); } .ln.tone { stroke: var(--tone); }
.dot.ink { fill: var(--fg); } .dot.tone { fill: var(--tone); } .dot.c1 { fill: var(--c1); } .pt2 { stroke: var(--panel); stroke-width: 1.5; } .pt2.tone { fill: var(--tone); } .pt2.c1 { fill: var(--c1); } .hit { fill: transparent; } .hit:hover { fill: var(--fg); fill-opacity: 0.25; }
.legend { display: flex; flex-wrap: wrap; gap: 6px 18px; font-size: 13px; align-items: center; margin: 4px 0 2px; } .lg { display: inline-flex; align-items: center; gap: 6px; } .lg svg { width: 30px; height: 10px; }
table { border-collapse: collapse; width: 100%; font-size: 13.5px; } th { text-align: left; font-weight: 500; color: var(--dim); font-size: 12.5px; } th.num { text-align: right; font-family: inherit; } th, td { padding: 6px 10px 6px 0; border-bottom: 1px solid var(--border); vertical-align: top; } .scroll { overflow-x: auto; }
table.nums { font-size: 12px; } table.nums th { font-size: 11px; min-width: 62px; text-align: right; vertical-align: bottom; } details summary { cursor: pointer; color: var(--dim); font-size: 13.5px; margin-top: 6px; }
.toggle { float: right; font: inherit; font-size: 12.5px; background: var(--panel); color: var(--fg); border: 1px solid var(--border); border-radius: 6px; padding: 4px 10px; cursor: pointer; }
.tag { display: inline-block; font-size: 11.5px; padding: 1px 7px; border-radius: 10px; border: 1px solid var(--border); white-space: nowrap; } .tag.rd { border-color: var(--warn); color: var(--warn); } .tag.no { color: var(--dim); } .tag.ok { border-color: var(--ok); color: var(--ok); }
.lb2 { fill: var(--dim); font: 400 12px 'IBM Plex Sans', sans-serif; }
figure { margin: 0; } figure img { width: 100%; height: auto; display: block; border-radius: 6px; border: 1px solid var(--border); cursor: pointer; }
@media (max-width: 760px) { .scroll > table:not(.nums) { min-width: 620px; } }
@media print { .toggle { display: none; } .card { break-inside: avoid; } }
`;

const NAMES = { mu: 'friction μ', torsion_factor: 'torsion factor', stick_strength: 'stick strength', activation: 'activation', stiffness: 'stiffness factor', strength: 'contact strength', rot_factor: 'rotational friction factor', rot_friction: 'rotational friction', beam_mode: 'beam mode',
  activation_flat: 'activation, flat', activation_edge: 'activation, on edge', activation_twist: 'activation, twist', stiffness_flat: 'stiffness, flat', stiffness_edge: 'stiffness, on edge', stiffness_twist: 'stiffness, twist' };
const num = (v) => (typeof v !== 'number' ? String(v) : Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en-GB') : String(+v.toPrecision(4)));

export function reportPage(test, R = {}) {
  const NEW = R.fit || R.base, OLD = R.fit && R.base ? R.base : null, fitted = !!R.fit; if (!NEW) throw new Error('no replay to report: Check or Fit first');
  const sheet = test.sheet, KN = test.rig.knots, ORDER = Object.keys(KN), n = test.replay.n_steps, cyc = test.replay.cycles, dmm = 1e3 * test.replay.dmax, NP = 2 * n * cyc;
  const M = (r) => (r ? TF.misfits(test, r.run) : null), mNew = M(NEW), mOld = M(OLD), mTw = M(R.twice), J = (m) => (m ? TF.objectiveOf(test, m) : NaN), W = TF.weightsOf(test);
  const sNew = TF.series(test, NEW.run), sOld = OLD ? TF.series(test, OLD.run) : null;
  const MODEL = fitted ? 'model, fitted values' : 'model, the scene\'s own values', OLDN = 'model, the scene\'s own values';
  const probe = test.rig.probe || {}, pmode = probe.fasten === false ? 'not fastened' : probe.clamp === false ? 'swivel (no slide, free to turn)' : 'fixed (no slide, no turn)';
  const HN = R.noiseAt ?? R.noise ?? NaN, turns = sNew.turns, cyTxt = cyc === 1 ? 'the one cycle' : `the ${cyc} cycles one after the other`;

  // ---------------------------------------------------------------------------------------------- charts
  const steps = Array.from({ length: NP + 1 }, (_, i) => i);
  const stepAxis = { xs: steps, xdom: [0, NP], xt: Array.from({ length: 2 * cyc + 1 }, (_, i) => i * n), xfmt: (v) => ((v / n) % 2 ? dmm : 0), xlab: `travel [mm], ${cyTxt}`, marks: turns.map(x => ({ x })), tip: (i) => `cycle ${sNew.cycle[i] + 1}, ${Math.round(sNew.d[i])} mm` };
  const legend = (items) => `<div class="legend">${items.map(([cls, name, how]) => `<span class="lg"><svg viewBox="0 0 30 10">${how === 'dots' ? `<circle class="dot ${cls}" cx="8" cy="5" r="2.6"/><circle class="dot ${cls}" cx="15" cy="5" r="2.6"/><circle class="dot ${cls}" cx="22" cy="5" r="2.6"/>` : `<path class="ln ${cls}${how === 'dash' ? ' ret' : ''}" d="M1 5H29"/>`}</svg>${esc(name)}</span>`).join('')}</div>`;
  const LEG = legend([['ink', 'test', 'dots'], ['c1', MODEL], ...(OLD ? [['tone', OLDN, 'dash']] : [])]);
  const three = (t, a, b) => [{ name: 'test', short: 'test', cls: 'ink', ys: t, dots: true }, ...(OLD && b ? [{ name: OLDN, short: 'scene', cls: 'tone', dash: true, ys: b }] : []), { name: MODEL, short: 'model', cls: 'c1', ys: a }];
  const wn = (o) => `<div class="wide">${lc({ w: 900, h: 300, ...stepAxis, labels: false, ...o })}</div><div class="narrow">${lc({ w: 360, h: 250, ...stepAxis, labels: false, ...o })}</div>`;
  const small = (o) => lc({ w: 440, h: 240, ...stepAxis, labels: false, ...o });
  const utm = test.utm, loop = []; if (utm && utm.t) { const k = Math.max(1, Math.floor(utm.t.length / 1500)); for (let i = 0; i < utm.t.length; i += k) loop.push([utm.d[i], utm.f[i]]); }
  const loopOf = (s) => s.d.map((d, i) => [d, s.force.model[i], i ? `cycle ${s.cycle[i] + 1}, ${s.branch[i] === 'load' ? 'loading' : 'unloading'}, ${Math.round(d)} mm` : 'start']);
  const K = (s, k, key) => s.knots[k][key], hasSl = ORDER.length > 0, hasBend = hasSl && mNew.bend && !mNew.bend.none && ORDER.some(k => K(sNew, k, 'bend_over').model.some((v, i) => i && fin(v)));
  const atTurns = (a) => turns.map(i => a[i]);
  let NO = 0; const H = (t) => `<h2>${++NO} ${t}</h2>`;

  // ---------------------------------------------------------------------------------------------- the head
  const closer = fitted && OLD ? (J(mOld) - J(mNew) > 2 * (HN || 0) ? 'brings the model clearly closer to the test' : J(mOld) - J(mNew) > (HN || 0) ? 'brings the model a little closer to the test' : 'does not bring the model closer to the test than the replay can tell apart') : '';
  const partRow = (label, m) => (m ? `<tr><td style="text-align:left;font-family:inherit">${label}</td><td class="num">${pc(m.force.rel)}</td><td class="num">${pc(m.slide.rel)}</td><td class="num">${m.bend && !m.bend.none ? pc(m.bend.rel) : '—'}</td><td class="num">${f1(J(m), 4)}</td>${ORDER.flatMap(k => ['over', 'under'].map(ch => `<td class="num">${f1(m.slide.parts && m.slide.parts[`${k}.${ch}`] ? m.slide.parts[`${k}.${ch}`].rms : NaN, 2)}</td>`)).join('')}</tr>` : '');
  const head = `<h1>${esc(test.name)}: ${fitted ? 'the fit against the test' : 'the scene\'s own values against the test'}</h1>
<p class="sub">${[sheet.material, sheet.test].filter(Boolean).map(esc).join(' · ')}${sheet.material || sheet.test ? ' · ' : ''}load at ${probe.knot != null ? `c${probe.knot}` : 'the probe knot'}, ${esc(pmode)} · 0 to ${f1(dmm, 0)} mm and back, ${cyc} cycle${cyc === 1 ? '' : 's'}${test.replay.probe === 'rope' ? ` · rope to a pulley ${f1(1e3 * test.replay.rope_len, 0)} mm below, pre-load ${num(test.replay.pretension)} N` : ''}${R.made ? ` · made ${esc(R.made)} in Weave, Simulate › Test` : ''}</p>
<div class="card" style="border-left:3px solid var(--accent)">
<p style="margin:0"><b>Short answer.</b> ${fitted ? (OLD ? `The fit ${closer}: objective ${f1(J(mOld), 4)} with the scene's own values, ${f1(J(mNew), 4)} with the fitted set${fin(HN) ? ` (the replay's own noise is ${f1(HN, 3)})` : ''}.` : `With the fitted set the objective is ${f1(J(mNew), 4)}.`) : `No fit yet. With the scene's own values the objective is ${f1(J(mNew), 4)}${fin(R.noise) ? ` (the replay's own noise is ${f1(R.noise, 3)})` : ''}.`} Force ${pc(mNew.force.rel)}, slides ${pc(mNew.slide.rel)}${hasBend ? `, bending ${pc(mNew.bend.rel)}` : ''} off the test.</p>
<div class="scroll" style="margin-top:8px"><table class="nums"><tr><th style="text-align:left">Misfit against the test</th><th>force</th><th>slides</th><th>bending</th><th>objective</th>${ORDER.flatMap(k => ['over', 'under'].map(ch => `<th>c${KN[k]} ${ch} [mm]</th>`)).join('')}</tr>
${partRow('the scene\'s own values', fitted ? mOld : mNew)}${fitted ? partRow('<b>the fitted set</b>', mNew) : ''}${mTw ? partRow('the fitted set, with twice the iterations a step', mTw) : ''}</table></div>
<p class="cap">Force: RMS over the ${NP} points / peak force. Slides: RMS / largest measured range. Bending: RMS of the change of curvature / largest measured range. Objective = force + ${W.slide} × slides${W.bend ? ` + ${W.bend} × bending` : ''}.${ORDER.length ? ' The last columns are the slide misfit of each lath in mm.' : ''}${mTw ? ` The last row is the same set replayed with ${2 * test.replay.step_iter} iterations a step in place of ${test.replay.step_iter}: its distance to the row above is the replay's own noise.` : ''}</p>
</div>`;

  // ---------------------------------------------------------------------------------------------- 1 force
  const fT = sNew.force.test, fN = sNew.force.model, fO = sOld ? sOld.force.model : null;
  const force = `${H('Force at the probe knot')}
<div class="card"><h3>Force against travel${cyc > 1 ? `, the ${cyc} cycles` : ''}</h3>${legend([['ink', 'test (UTM record)'], ['c1', MODEL], ...(OLD ? [['tone', OLDN, 'dash']] : [])])}
<div class="wide">${xy({ series: [{ name: 'test', cls: 'ink', thin: true, pts: loop }, ...(OLD ? [{ name: OLDN, cls: 'tone', dash: true, pts: loopOf(sOld) }] : []), { name: 'model', cls: 'c1', dots: true, pts: loopOf(sNew) }], xdom: [0, dmm], xlab: 'travel of the UTM [mm]', ylab: 'force [N]', unit: 'N' })}</div>
<div class="narrow">${xy({ w: 360, h: 280, series: [{ name: 'test', cls: 'ink', thin: true, pts: loop }, { name: 'model', cls: 'c1', pts: loopOf(sNew) }], xdom: [0, dmm], xlab: 'travel [mm]', ylab: 'force [N]', unit: 'N' })}</div>
<p class="cap">${test.replay.probe === 'rope' ? `Zero is the pre-load of ${num(test.replay.pretension)} N, as on the UTM. ` : ''}The upper branch of each loop is loading, the lower one unloading.</p></div>
<div class="card"><h3>Force at the ${NP} points of the fit</h3>${LEG}
${wn({ series: three(fT, fN, fO), ylab: 'force [N]', unit: 'N' })}
<p class="cap">Dotted lines: the turns at ${f1(dmm, 0)} mm. Peak force of the test ${f1(Math.max(...fT.filter(fin)))} N, of the model ${f1(Math.max(...fN.filter(fin)))} N. RMS difference ${f1(mNew.force.rms)} N.</p></div>`;

  // ---------------------------------------------------------------------------------------------- 2 slides, 3 bending
  const pair = (k, kind, ylab, unit) => `<div class="g2">${['over', 'under'].map(ch => { const key = kind === 'bend' ? `bend_${ch}` : ch; return `<div><div class="cap">${ch} lath</div>${small({ series: three(K(sNew, k, key).test, K(sNew, k, key).model, sOld && K(sOld, k, key).model), ylab, unit })}</div>`; }).join('')}</div>`;
  const slides = hasSl ? `${H(`Slides at the ${ORDER.length === 1 ? 'tracked knot' : `${ORDER.length} tracked knots`}`)}
${ORDER.map(k => `<div class="card"><h3>${esc(k)} · c${KN[k]}: slide along the over lath, and along the under lath</h3>${LEG}${pair(k, 'slide', 'slide [mm]', 'mm')}
<p class="cap">In the direction the tapes count. At ${f1(dmm, 0)} mm${cyc > 1 ? `, mean of the ${cyc} cycles` : ''}: over lath test ${f1(mean(atTurns(K(sNew, k, 'over').test)))} mm, model ${f1(mean(atTurns(K(sNew, k, 'over').model)))} mm · under lath test ${f1(mean(atTurns(K(sNew, k, 'under').test)))} mm, model ${f1(mean(atTurns(K(sNew, k, 'under').model)))} mm.</p></div>`).join('')}` : '';
  const rest = (k, ch) => (mNew.bend.rest && mNew.bend.rest[`${k}.${ch}`]) || {};
  const bending = hasBend ? `${H(`Bending of the laths at the ${ORDER.length === 1 ? 'knot' : 'knots'}`)}
<p>The tracker gives the curvature of each lath over its taped stretch, and the replay reads the same stretch of the model. Drawn is the change from the state at rest.</p>
${ORDER.map(k => `<div class="card"><h3>${esc(k)} · c${KN[k]}: how the bending of the two laths changes</h3>${LEG}${pair(k, 'bend', 'change of curvature [1/m]', '1/m')}
<p class="cap">Plus: the lath becomes more convex towards the camera. At rest the over lath has ${f1(rest(k, 'over').test)} 1/m in the test and ${f1(rest(k, 'over').model)} in the model, the under lath ${f1(rest(k, 'under').test)} and ${f1(rest(k, 'under').model)}.</p></div>`).join('')}` : '';

  // ---------------------------------------------------------------------------------------------- 4 the knots, as pictures
  const P = R.pictures, img = (src, alt, file) => `<img alt="${esc(alt)}" data-name="${esc(file)}" src="${src}">`;
  let knots = '';
  if (P && P.states && P.states.length) {
    const peaks = P.states.filter(s => /^peak/.test(s.tag)), shown = [P.states[0], ...peaks], safe = String(test.name).replace(/[^\w.-]+/g, '_');
    const row = (k) => `<div class="card"><h3>${esc(k)} · c${KN[k]}</h3>
<div class="g4">${shown.map(s => (P.knots[k] && P.knots[k][s.tag] ? `<figure>${img(P.knots[k][s.tag], `${k} ${s.words}`, `${safe}_${k}_c${KN[k]}_${s.tag}.jpg`)}<figcaption class="cap">${esc(s.words)}</figcaption></figure>` : '')).join('')}</div>
<div class="scroll"><table class="nums"><tr><th style="text-align:left">slide at ${f1(dmm, 0)} mm [mm]</th>${peaks.map(s => `<th>cycle ${s.cycle + 1}, model</th><th>cycle ${s.cycle + 1}, test</th>`).join('')}</tr>
${['over', 'under'].map(ch => `<tr><td style="text-align:left;font-family:inherit">${ch} lath, from ${ch === 'over' ? 'O' : 'U'}</td>${peaks.map(s => `<td class="num">${f1(Math.abs(K(sNew, k, ch).model[s.step]))}</td><td class="num">${f1(Math.abs(K(sNew, k, ch).test[s.step]))}</td>`).join('')}</tr>`).join('')}</table></div></div>`;
    const ov = ['rest', 'peak1'].map(t => { const s = P.states.find(x => x.tag === t); return s && P.overview[t] ? `<figure>${img(P.overview[t], `the weave ${s.words}`, `${safe}_weave_${t}.jpg`)}<figcaption class="cap">${esc(s.words)}</figcaption></figure>` : ''; }).join('');
    const sec = P.section_mm || (test.model && test.model.sc && test.model.sc.section ? 1e3 * test.model.sc.section.height : NaN);
    knots = `${H(`The ${ORDER.length === 1 ? 'knot' : `${ORDER.length} knots`} at ${f1(dmm, 0)} mm${cyc > 1 ? ' in each cycle' : ''}, as the model has ${ORDER.length === 1 ? 'it' : 'them'}`)}
<p>Pictures from the Simulate view${P.from ? `, ${esc(P.from)}` : ''}. Each knot is looked at along its own normal, with its over lath lying level, and a picture is about ${P.field_mm} mm across. The ring is the knot. O and U are the places on the over and the under lath that lay in the knot at rest, as the tapes mark them in the test, so the way from a letter to the ring is the slide. Click a picture to save it.</p>
${ov ? `<div class="card"><h3>The weave, and where the knots are</h3><div class="g2">${ov}</div></div>` : ''}
${ORDER.map(row).join('')}
<div class="card"><h3>How far apart the model holds the two laths at each knot</h3>
<div class="scroll"><table class="nums"><tr><th style="text-align:left">centre line to centre line [mm]</th>${P.states.map(s => `<th>${esc(s.words.replace(', before the test', ''))}</th>`).join('')}</tr>
${ORDER.map(k => `<tr><td style="text-align:left;font-family:inherit">${esc(k)} · c${KN[k]}</td>${P.states.map(s => `<td class="num">${f1(P.apart[s.tag] ? P.apart[s.tag][k] : NaN)}</td>`).join('')}</tr>`).join('')}</table></div>
<p class="cap">${fin(sec) ? `Laths of ${num(+sec.toFixed(2))} mm that touch are ${num(+sec.toFixed(2))} mm apart. ` : ''}More than the lath thickness is a gap between the laths in the model. The tracker reads the tapes as if the laths touched.</p></div>`;
  } else if (hasSl) {
    knots = `${H('The knots, as the model has them')}<p class="cap">No pictures in this report. In Simulate, press Replay on the play bar, let the test play to its end, then export the report again: the pictures are taken from the states the play keeps at rest and at every turn.</p>`;
  }

  // ---------------------------------------------------------------------------------------------- 5 the values
  const sc0 = test.model.sc, cur = (k) => (TF.replay.PARAMS[k] ? TF.replay.PARAMS[k][0](sc0) : sc0.beam ? sc0.beam[k] : undefined);
  const box = R.box || (R.best ? Object.keys(R.best).filter(k => typeof R.best[k] === 'number' && NAMES[k] && !(R.fixed && k in R.fixed)) : []), held = R.held || {}, sens = R.sens || {};
  const heldTag = (s) => (s === 'firmly' ? '<span class="tag ok">held firmly</span>' : s === 'not held' ? '<span class="tag no">not held</span>' : s ? `<span class="tag rd">held ${esc(s)}</span>` : '—');
  const log = R.log || [], best = log.reduce((b, e) => (!b || e.J < b.J ? e : b), null);
  const searchChart = () => { const ys = log.map(e => e.J), bs = []; let b = Infinity; for (const y of ys) { b = Math.min(b, y); bs.push(b); }
    return lc({ w: 900, h: 240, xs: ys.map((_, i) => i + 1), xdom: [1, Math.max(log.length, 2)], series: [{ name: 'each replay', short: 'each replay', cls: 'tone', ys, dots: true }, { name: 'best so far', short: 'best so far', cls: 'c1', ys: bs }], xlab: 'replay, in the order they ran', ylab: 'objective', zero: false, xfmt: (v) => Math.round(v), tip: (i) => `replay ${i + 1}, generation ${log[i].gen}` }); };
  const fx = Object.entries(R.fixed || {}).filter(([k]) => k !== 'beam_mode' && k !== 'rot_friction');
  const values = `${H('The values')}
<div class="scroll"><table><tr><th>Value</th><th class="num">scene</th>${fitted && R.best ? '<th class="num">fitted</th>' : ''}${fitted ? '<th>Does the test hold it?</th><th>Objective when the value is changed</th>' : ''}</tr>
${box.map(k => `<tr><td>${esc(NAMES[k] || k)}</td><td class="num">${num(cur(k))}</td>${fitted && R.best ? `<td class="num">${num(R.best[k])}</td>` : ''}${fitted ? `<td>${heldTag(held[k])}</td><td class="cap">${sens[k] ? `× 0.8: ${sens[k].minus20 >= 0 ? '+' : ''}${sens[k].minus20} · × 1.25: ${sens[k].plus25 >= 0 ? '+' : ''}${sens[k].plus25}` : ''}</td>` : ''}</tr>`).join('')}
<tr><td colspan="5" class="cap">${fx.length ? `Kept as set: ${fx.map(([k, x]) => `${esc(NAMES[k] || k)} ${num(x)}`).join(', ')}. ` : ''}Rotational friction ${sc0.contact.rot_friction || probe.clamp !== false ? 'on' : 'off'}, beam mode ${esc((R.best && R.best.beam_mode) || (sc0.beam && sc0.beam.mode) || 'simple')}. Section ${num(+(1e3 * sc0.section.width).toFixed(2))} × ${num(+(1e3 * sc0.section.height).toFixed(2))} mm.</td></tr></table></div>
${fitted && Object.keys(held).length ? `<p class="cap">A value counts as held when a change by a fifth (× 0.8 or × 1.25) moves the objective by more than twice the replay's noise, and as held firmly from four times. The noise is the difference between a replay and the same replay with twice the iterations a step${fin(R.noise) ? `: ${f1(R.noise, 3)} with the scene's own values` : ''}${fin(R.noiseAt) ? `, ${f1(R.noiseAt, 3)} at the fitted set` : ''}. The larger of the two is used.</p>` : ''}
${log.length > 1 ? `<p>The search is CMA-ES: ${log.length} replays in ${Math.max(...log.map(e => e.gen || 0))} generation${Math.max(...log.map(e => e.gen || 0)) === 1 ? '' : 's'}.${R.message ? ` It stopped because ${esc(R.message)}.` : ''}</p>
<div class="card"><h3>The search: the objective of every replay</h3>${searchChart()}<p class="cap">Lower is closer to the test.${fin(HN) ? ` Two sets that differ by less than the replay's own noise, ${f1(HN, 3)}, cannot be told apart.` : ''}</p></div>
<details><summary>Every replay of the search (${log.length})</summary><div class="scroll"><table class="nums"><tr><th>generation</th>${box.map(k => `<th>${esc(NAMES[k] || k)}</th>`).join('')}<th>force</th><th>slides</th><th>bending</th><th>objective</th></tr>
${log.map(e => `<tr${e === best ? ' style="font-weight:600"' : ''}><td class="num">${e.gen}</td>${box.map(k => `<td class="num">${num(e.values[k])}</td>`).join('')}<td class="num">${pc(e.force_rel)}</td><td class="num">${pc(e.slide_rel)}</td><td class="num">${pc(e.bend_rel)}</td><td class="num">${f1(e.J, 4)}</td></tr>`).join('')}</table></div><p class="cap">Generation 0 is the start. The best replay is in bold.</p></details>` : ''}`;

  // ---------------------------------------------------------------------------------------------- 6 what the graphs say
  const said = (t, m, tol) => { if (!fin(t) || !fin(m)) return '—'; if (Math.abs(m - t) <= Math.max(tol, 0.1 * Math.abs(t))) return 'matches'; if (Math.abs(t) > tol && Math.abs(m) > tol && Math.sign(t) !== Math.sign(m)) return 'the model goes the other way'; if (Math.abs(t) <= tol) return 'the model moves where the test stays'; const r = m / t; return r < 1 ? `the model has ${Math.round(100 * r)} % of it` : r >= 1.8 ? `the model has ${r.toFixed(1)} times as much` : `the model has ${Math.round(100 * (r - 1))} % more`; };
  const rowS = (what, tv, mv, d, tol, unit) => `<tr><td>${what}</td><td class="num">${tv.some(fin) ? `${range(tv, d)} ${unit}` : '—'}</td><td class="num">${mv.some(fin) ? `${range(mv, d)} ${unit}` : '—'}</td><td>${said(mean(tv), mean(mv), tol)}</td></tr>`;
  const back = []; for (let c = 0; c < cyc; c++) { let bi = -1, bd = Infinity; for (let i = 1; i <= NP; i++) if (sNew.cycle[i] === c && sNew.branch[i] !== 'load') { const dd = Math.abs(sNew.d[i] - 0.2 * dmm); if (dd < bd) { bd = dd; bi = i; } } if (bi > 0 && bd < 0.26 * dmm / n + 1e-9) back.push(bi); }
  const work = (f) => Array.from({ length: cyc }, (_, c) => { let w = 0; for (let i = 2 * n * c; i < 2 * n * (c + 1); i++) w += 0.5 * (f[i] + f[i + 1]) * (sNew.d[i + 1] - sNew.d[i]); return w / 1e3; });
  const restless = NEW.run.resid ? NEW.run.resid.filter(x => x > (test.replay.resid_tol ?? 0.05)).length : null;
  const worst = ORDER.flatMap(k => ['over', 'under'].map(ch => ({ k, ch, rms: mNew.slide.parts && mNew.slide.parts[`${k}.${ch}`] ? mNew.slide.parts[`${k}.${ch}`].rms : NaN }))).filter(x => fin(x.rms)).sort((a, b) => b.rms - a.rms)[0];
  const heldList = Object.entries(held).filter(([, s]) => s !== 'not held').map(([k, s]) => `${NAMES[k] || k} (${s})`), loose = Object.entries(held).filter(([, s]) => s === 'not held').map(([k]) => NAMES[k] || k);
  const reading = `${H('What the graphs say')}
<p>Written by the app from the numbers of this report. It compares the model with the test; it does not explain a difference.</p>
<div class="scroll"><table><tr><th>What</th><th class="num">Test</th><th class="num">Model</th><th>Model against test</th></tr>
${rowS(`Force at ${f1(dmm, 0)} mm`, atTurns(fT), atTurns(fN), 1, 1, 'N')}
${back.length ? rowS(`Force on the way back, at ${f1(sNew.d[back[0]], 0)} mm`, back.map(i => fT[i]), back.map(i => fN[i]), 1, 1, 'N') : ''}
${rowS('Work lost in one cycle', work(fT), work(fN), 2, 0.05, 'J')}
${ORDER.flatMap(k => ['over', 'under'].map(ch => rowS(`${esc(k)} · c${KN[k]}, slide along the ${ch} lath at ${f1(dmm, 0)} mm`, atTurns(K(sNew, k, ch).test), atTurns(K(sNew, k, ch).model), 1, 0.5, 'mm'))).join('')}
${hasBend ? ORDER.flatMap(k => ['over', 'under'].map(ch => rowS(`${esc(k)} · c${KN[k]}, change of bending of the ${ch} lath at ${f1(dmm, 0)} mm`, atTurns(K(sNew, k, `bend_${ch}`).test), atTurns(K(sNew, k, `bend_${ch}`).model), 1, 0.3, '1/m'))).join('') : ''}
</table></div>
<p class="cap">A range is over the ${cyc} cycle${cyc === 1 ? '' : 's'}. "Matches" means within a tenth of the test's value, or within 1 N, 0.5 mm, 0.3 1/m, 0.05 J. The work lost is the area of the force loop between the points of the fit, for test and model alike.</p>
<ul>
${worst ? `<li>The slide furthest off is along the ${worst.ch} lath of ${esc(worst.k)} · c${KN[worst.k]}: ${f1(worst.rms, 1)} mm RMS.</li>` : ''}
${fitted && Object.keys(held).length ? `<li>${heldList.length ? `This test holds ${heldList.map(esc).join(', ')}.` : 'This test holds none of the fitted values beyond the replay\'s noise.'}${loose.length ? ` Not held, so other values would fit as well: ${loose.map(esc).join(', ')}.` : ''}</li>` : ''}
${restless != null ? `<li>${restless} of the ${NP} steps of this replay did not come to rest within the iterations of a step.</li>` : ''}
<li>These values come from one test. Nothing in this report checks them on another weave.</li>
</ul>`;

  const body = [head, force, slides, bending, knots, values, reading].filter(Boolean).join('\n\n');
  const title = `${test.name}: ${fitted ? 'the fit against the test' : 'the scene\'s own values against the test'}`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&display=swap">
<style>${CSS}</style></head><body><main>
<button class="toggle" onclick="var r=document.documentElement,d=r.dataset.theme==='dark'||(!r.dataset.theme&&matchMedia('(prefers-color-scheme: dark)').matches);r.dataset.theme=d?'light':'dark'">Light / dark</button>
${body}
</main>
<script>document.addEventListener('click',function(e){var i=e.target;if(i&&i.tagName==='IMG'&&i.dataset.name){var a=document.createElement('a');a.href=i.src;a.download=i.dataset.name;document.body.appendChild(a);a.click();a.remove();}});</script>
</body></html>
`;
}
