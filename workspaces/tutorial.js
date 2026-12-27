// The snowman tutorial: what the guide (shell/guide.js) says, how it sees that a task is done, how the app does it.
//
// Model, Simulate, Assemble, in this order: the snowman is grown, it is seen whether it stands, and it is woven on the
// relaxed shape (Ji, 26 Dec 2026: "change order, because doing a basic simulation setup that shows a relaxed model in
// assemble"). 12 tasks, five tips, a start card and a last card, as in the slides of 26 Dec.
//
// Every sentence of the tutorial is in this file. The words are the project's: lattice, site, knot, lath, piece, joint;
// "cell" is the opening the laths close, "Anchors" is the panel, what is added there is a support, a "step" is a step of
// the assembly, so the parts of the tutorial are tasks.
//
// Nothing is acted out: the tasks use the controls of the apps, and the runs are real runs. "Skip the wait" opens what
// such a run comes to: examples/tutorial/snowman.json and its two files, the field of the lattice grown at a = 2.89 cm and the state
// of the solver on it, standing (made by tools/make_tutorial_ready.cjs). It is used only for that very lattice; for a
// lattice of another edge a, the run in progress is stopped and shared as it is.
import { shapeStore } from '../shared/shape-store.js';
import { discStore } from '../shared/disc-store.js';
import { statsOf } from '../shared/discretisation.js';
import { landing, landingURL } from '../shared/landing.js';
import { readyHead, readyArrays, openReady } from '../shared/ready.js';
import { remaining } from './assemble-lengths.js';

const SURFACE = 'snowmen', HEIGHT = 30, A_START = 4, A_GOAL = 3, A_TOL = 0.25;   // cm
const LEAN = 4.5;                                                    // cm: a knot has moved that far: the snowman leans over
const LOW = 0.15, HIGH = 0.2, HOLDS = 6;                             // a support is at the base when it holds this many knots in the lowest part of the height
const SETTLED = 5000;                                                // iterations after which a run may be stopped and shared as it is
const LONG = 30000, STILL = 0.02;                                     // a run this long whose knots move less than this (cm) in 2000 iterations has settled for the eye, whatever the residual
const LATH = 120;                                                    // cm: what the app types when it does the task
const UNIT_CM = { mm: 0.1, cm: 1, m: 100 };
const READY = new URL('../examples/tutorial/snowman.json', import.meta.url).href;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function snowman(api) {
  const { M, store, state, prefs, take, until, safe, guide } = api;
  const mo = () => M.model, si = () => M.simulate, as = () => M.assemble;
  const S = () => mo()?.WS.app?.S, A = () => si()?.WS.app?.A, W = () => as()?.WS.app;
  /** a field of an app, as if it had been typed */
  const type = (m, id, v) => { const e = typeof id === 'string' ? m.$(id) : id; if (!e) return; e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); };
  const inFront = (id) => state.ws === id && !!M[id] && M[id].ready && !M[id].busy;
  const has = (id) => !!store.lattice && inFront(id) && store.held[id] === store.lattice.version;
  const G = { chips: [], v0: 0, typed: 0, low: null };

  // ------------------------------------------------------------------------------------------------ the ready lattice and run
  let ready = null;                                                  // { surface, a, sites, run, arrays, url }, and its arrays once they are read: arr
  const load = async () => (ready ??= await readyHead(READY));
  /** the arrays of the run come while the user is still in Model or at the first run */
  const loadRun = async () => { const r = await load(); if (r && !r.arr) r.arr = await readyArrays(r, Object.keys(r.arrays).filter((k) => k !== 'field')); return r && r.arr ? r : null; };

  // ------------------------------------------------------------------------------------------------ Model
  const aCm = () => { const s = S(); return s ? s.a * s.scale : 0; };
  /** the lattice closes over the whole surface: every edge has two triangles */
  const covers = () => { const s = S(), l = s && s.lat; if (!l || !l.tris || !l.tris.length || !s.carrier || s.shownStep < 0) return false; const n = l.P.length / 3; return l.tris.length / 3 === 2 * (n - s.carrier.chi) && [...(l.interior || [])].every(Boolean); };
  const sites = () => { const l = S()?.lat; return l ? l.P.length / 3 : 0; };
  let run = { at: -1, k: 0, n: 0 };
  /** … and three read-outs in a row have the same sites: it has come to rest */
  function rests() {
    const s = S(); if (!s || !covers()) { run = { at: -1, k: 0, n: 0 }; return false; }
    const n = sites(); if (n !== run.n) run = { at: s.lastExtract, k: 1, n }; else if (s.lastExtract > run.at) { run.at = s.lastExtract; run.k++; }
    return run.k >= 3 || G.opened;
  }
  const settled = () => { const s = S(); return !!s && !!s.solver && s.solver.steps >= Math.min(s.target, s.maxSteps) && s.solver.steps > 0 && !s.pumping; };
  /** growing stops where it is: the lattice is handed on as it is on the screen, and Simulate has the processor for itself */
  function stopGrowing() { const m = mo(); if (S()?.solver) m.def.lattice.stop(m); }
  async function openSnowman() {
    await until(() => S()?.carrier && S().solver, 60000);              // Start pressed while the page still loads its first surface
    const m = mo(), app = m.WS.app, s = S(), was = s.carrier && s.carrier.name !== SURFACE ? s.scale : m.scaleOf ? m.scaleOf.else : 1;
    G.opened = false; run = { at: -1, k: 0, n: 0 };
    const local = m.root.querySelector('#seed-mode [data-mode="local"]'); if (local && !local.classList.contains('on')) local.click();
    await app.loadCarrierByName(SURFACE); if (S().carrier?.name !== SURFACE) throw new Error(`no surface ${SURFACE}`);
    type(m, 'nb-h', HEIGHT); type(m, 'nb-a', A_START / s.scale);
    m.scaleOf = { surface: SURFACE, scale: s.scale, else: was, seen: s.carrier };                       // another surface gets the scale from before again
    m.share = true;                                                  // the snowman takes the place of what was open: the card has said so
    s.api.run(10000);
  }

  // ------------------------------------------------------------------------------------------------ Simulate
  const cmOf = (a) => UNIT_CM[a.scene.units.length] || 1;
  const st = () => A()?.model?.st || null;
  const movedCm = () => { const a = A(), s = st(); if (!s || !a.scene) return 0; let d = 0; for (let i = 0; i < s.X.length; i += 3) d = Math.max(d, (s.X[i] - s.X0[i]) ** 2 + (s.X[i + 1] - s.X0[i + 1]) ** 2 + (s.X[i + 2] - s.X0[i + 2]) ** 2); return Math.sqrt(d) * cmOf(a); };
  const it = () => st()?.iteration | 0;
  const running = () => !!A()?.running;
  const ended = () => it() > 0 && !running() && (!!A().model.converged || it() >= (A().runUntil || Infinity));
  const click = (id) => si()?.$(id)?.click();
  /** the frames of the laths at the knots, with the height of each before the run: [{ f: [strand, k], z }] */
  function frames() {
    const a = A(), s = st(), app = si().WS.app; if (!s || !a.topo) return [];
    if (G.low && G.low.st === s) return G.low.list;
    const list = [...s.nodeFrameIds].map(([k, n]) => ({ f: app.fsplit(k), n, z: s.X0[3 * n + 2] })), z = list.map((x) => x.z), lo = Math.min(...z), hi = Math.max(...z);
    for (const x of list) x.h = (x.z - lo) / (hi - lo || 1);
    G.low = { st: s, list }; return list;
  }
  const key = (f) => `${f[0]}:${f[1]}`, base = () => new Set(frames().filter((x) => x.h <= LOW).map((x) => key(x.f)));
  /** how many of the knots of the selection are at the base */
  const picked = () => { const s = A()?.selection || []; if (!s.length) return 0; const low = base(); return s.filter((f) => low.has(key(f))).length; };
  /** how many of the knots of the supports are at the base */
  function atBase() {
    const a = A(); if (!a?.scene || !a.scene.anchors.length) return 0; const low = base(); let n = 0;
    for (const s of a.scene.anchors) { const q = s.select || {}; for (const id of q.type === 'knots' ? q.ids : q.type === 'frame' ? [q.id] : []) if (low.has(key(id))) n++; }
    return n;
  }
  const held = () => (A()?.scene?.anchors.length || 0) > 0;
  const idle = () => until(() => !A().busy, 8000);
  /** nothing holds the snowman, the ground is under it, and it is in its woven shape */
  async function setUp() {
    await until(() => has('simulate'), 20000); const m = si(), a = A(); if (!a.scene) return;
    for (let k = a.scene.anchors.length; k > 0; k--) m.root.querySelector('#list-anchors [data-del-anchor]')?.click();
    if (it() > 0 || running()) click('btn-reset');
    const fl = m.$('ck-floor'); if (fl && !fl.checked) fl.click();
  }
  /** Simulate was open before the tutorial: its scene may have other loads, another material, another section. It goes back
   *  to the scene the app starts with, before it takes the snowman */
  async function firstScene() {
    const m = si(); if (!m || !m.ready || G.fresh) return; G.fresh = true; const L = await landing(), url = L?.simulate?.scene; if (!url) return;
    m.busy = true; try { m.WS.app.stopRun(); await idle(); await m.WS.app.loadExample(landingURL(url)); m.latKey = m.def.lattice.current(m)?.key; } catch (e) { console.error(e); } m.busy = false;
  }
  /** the workspace in front showed another lattice before: it takes the snowman without asking (the start card has said so) */
  const takeOver = (id) => { const m = M[id]; if (inFront(id) && m.latKey !== undefined && store.lattice && store.held[id] !== store.lattice.version) take(m, m.ask ? { fit: true } : null); };

  /** is this the lattice of the ready run? the same laths and knots, every node within a twentieth of the edge a */
  function sameAsReady() {
    const s = st(), r = ready?.run; if (!s || !r || !ready.arr || s.n !== r.n || s.m !== r.m || s.K !== r.K) return false; if (G.same && G.same.st === s) return G.same.yes;
    const R = ready.arr.X0, tol = 0.05 * A_GOAL / cmOf(A()); let yes = true; for (let i = 0; i < R.length && yes; i++) if (Math.abs(R[i] - s.X0[i]) > tol) yes = false;
    G.same = { st: s, yes }; return yes;
  }
  /** the state of the ready run goes into the solver, which goes on from there with the supports the user has set */
  async function openRun() {
    const app = si().WS.app, a = app.A; app.stopRun(); await idle(); a.busy = true;
    try {
      const md = a.model, s = md.st, r = ready.arr, c = md.contact, f = md.floor; if (a.gpu) await a.gpu.download(0);
      for (let i = 0; i < s.X.length; i++) s.X[i] = s.X0[i] + (r.X[i] - r.X0[i]);
      s.Q.set(r.Q); s.u.set(r.u); s.nPrev.set(r.nPrev); s.lam.set(r.lam); s.slip.set(r.slip); s.stuck.set(r.stuck); s.V.fill(0); s.Wr.fill(0);
      if (c) for (const k of ['theta0', 'rotSlip', 'dent', 'dentE', 'climb', 'tanpsi', 'Fn', 'penAcc']) if (r['c_' + k]) c[k].set(r['c_' + k]);
      if (f) { if (r.f_ax) { f.ax.set(r.f_ax); f.ay.set(r.f_ay); } }
      s.iteration = ready.run.iteration; s.residual = ready.run.residual; md.kePrev = 0; md.converged = false;
      if (a.gpu) a.gpu._uploadState(0);
      app.view.updateGeometry(s);
    } finally { a.busy = false; }
    app.startRun();
  }
  /** a run that is stopped before its end: Assemble gets the shape as it is */
  async function shareNow() { const m = si(); m.WS.app.stopRun(); await idle(); await m.shape.share(true); }
  /** a long run in which nothing moves any more: with a support that holds the base on one side only, the residual can take
   *  much longer to come down than the shape needs to settle */
  function still() {
    const s = st(); if (!running() || it() < LONG - 2000) { G.last = null; return false; }
    if (!G.last || G.last.st !== s) { G.last = { st: s, at: it(), X: Float64Array.from(s.X) }; return false; } if (it() - G.last.at < 2000) return false;
    let d = 0; for (let i = 0; i < s.X.length; i++) d = Math.max(d, Math.abs(s.X[i] - G.last.X[i])); G.last = { st: s, at: it(), X: Float64Array.from(s.X) };
    return d * cmOf(A()) < STILL && it() >= LONG;
  }
  const shared = () => { const r = shapeStore.record; return !!r && r.version > G.v0; };

  // ------------------------------------------------------------------------------------------------ Assemble
  const plan = () => W()?.S?.plan || null, H = () => W()?.history;
  /** the Direction row as far as it is filled: from its name to its last tag */
  const directions = () => { const m = as(), a = m.root.querySelector('#history .hrow.dir .hlabel')?.getBoundingClientRect(), t = [...m.root.querySelectorAll('#d-seq .tag')].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0); return a && a.width && t.length ? { l: a.left, t: Math.min(a.top, ...t.map((r) => r.top)), r: Math.max(...t.map((r) => r.right)), b: Math.max(a.bottom, ...t.map((r) => r.bottom)) } : null; };
  const firstClosed = () => { const p = plan(); return p ? p.steps.findIndex((s) => s.closes) : -1; };
  const shape = () => as()?.shape;
  const field = () => as()?.root.querySelector('.wv-disc [data-k="lath"]');
  const lathNow = () => discStore.own.assemble?.lath ?? discStore.record?.settings.lath;
  const stats = () => { const s = safe(() => as().disc.state()); return s && s.strands ? statsOf(s.strands.flatMap((x) => x.pieces.map((p) => p.length)), lathNow()) : null; };
  /** the bounding box and the cut marks are off while the tutorial runs, for a calm view */
  function calm() { const m = as(); if (!m || G.chips.length) return; for (const k of ['bbox', 'cuts']) { const c = m.root.querySelector(`#chips [data-layer="${k}"]`); if (c && c.classList.contains('on')) { c.click(); G.chips.push(k); } } }
  function calmOff() { const m = as(); for (const k of G.chips.splice(0)) { const c = m?.root.querySelector(`#chips [data-layer="${k}"]`); if (c && !c.classList.contains('on')) c.click(); } }

  // ------------------------------------------------------------------------------------------------ where a point of a model is on the screen
  const mul = (m, x, y, z) => { const e = m.elements, w = e[3] * x + e[7] * y + e[11] * z + e[15]; return [(e[0] * x + e[4] * y + e[8] * z + e[12]) / w, (e[1] * x + e[5] * y + e[9] * z + e[13]) / w, (e[2] * x + e[6] * y + e[10] * z + e[14]) / w, w]; };
  function lens(id) {
    const v = M[id]?.WS.app?.view; if (!v || !v.camera) return null; const cam = v.camera, r = v.canvas.getBoundingClientRect(); cam.updateMatrixWorld(); if (v.group) v.group.updateMatrixWorld();
    const mat = cam.projectionMatrix.clone().multiply(cam.matrixWorldInverse); if (v.group) mat.multiply(v.group.matrixWorld);
    return (x, y, z) => { const p = mul(mat, x, y, z); return p[3] > 0 ? { x: r.left + (p[0] + 1) / 2 * r.width, y: r.top + (1 - p[1]) / 2 * r.height, d: p[3] } : null; };
  }
  function frameOf(id, P, pick = null) {
    const f = P && lens(id); if (!f) return null; let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity; const n = P.length / 3;
    for (const i of pick || Array.from({ length: n }, (_, k) => k)) { const q = f(P[3 * i], P[3 * i + 1], P[3 * i + 2]); if (q) { l = Math.min(l, q.x); r = Math.max(r, q.x); t = Math.min(t, q.y); b = Math.max(b, q.y); } }
    return r > l ? { left: l, top: t, right: r, bottom: b } : null;
  }
  const points = (id) => (id === 'model' ? S()?.lat?.P : id === 'simulate' ? st()?.X : W()?.view?.w?.V);
  /** the window to draw over the base, in the pixels of the window: seen from above, the far side of the base lies behind the
   *  belly, so it goes up only as far as no knot higher than HIGH is in it */
  function baseRect() {
    const s = st(), f = s && lens('simulate'); if (!f) return null; const all = frames().map((x) => ({ h: x.h, q: f(s.X[3 * x.n], s.X[3 * x.n + 1], s.X[3 * x.n + 2]) })).filter((x) => x.q);
    const box = (l) => l.reduce((b, { q }) => ({ l: Math.min(b.l, q.x), r: Math.max(b.r, q.x), t: Math.min(b.t, q.y), b: Math.max(b.b, q.y) }), { l: Infinity, r: -Infinity, t: Infinity, b: -Infinity });
    const low = all.filter((x) => x.h <= LOW), top = Math.max(...all.filter((x) => x.h > HIGH).map((x) => x.q.y)), near = low.filter((x) => x.q.y > top);
    return box(near.length >= 2 * HOLDS ? near : low);
  }
  const offset = (r) => { const o = document.getElementById('wv-guide').getBoundingClientRect(); return r && { l: r.l - o.left, t: r.t - o.top, r: r.r - o.left, b: r.b - o.top }; };

  // ================================================================================================ the twelve tasks
  /** what went wrong with the window or the support, before the task is said again */
  const missed = () => {
    const n = A()?.selection.length, on = A()?.scene?.anchors.length; if (!n && !on) return '';
    const k = n ? picked() : atBase(); return k >= HOLDS ? '' : k > 0 ? 'That holds too few knots. ' : 'That is not the base. ';
  };
  let aLast = 0, aSince = 0;
  const tasks = [
    { id: 'edge', ws: 'model', group: 'density', text: 'Drag edge length a until the length is about 3 cm.',
      enter: async (how) => { loadRun(); if (how === 'next' || S().carrier?.name !== SURFACE) await openSnowman(); if (how === 'back') { aLast = aCm(); aSince = -1e9; } else aLast = 0; },
      beat: () => { const s = S(); if (s.refine && !G.refining) { G.refining = true; Promise.resolve(s.api.setRefine(0)).catch(() => {}).then(() => { G.refining = false; }); } },                    // a finer carrier (×2, ×4, ×8) has no edge of 3 cm in its range
      rings: () => [{ el: mo().$('sl-a') }, { el: mo().root.querySelector('#sec-density .readout.wv-d'), pad: 3 }],
      done: () => { const a = aCm(), t = performance.now(); if (a !== aLast) { aLast = a; aSince = t; } return Math.abs(a - A_GOAL) <= A_TOL && t - aSince > 700 && Math.abs(+mo().$('nb-a').value - S().a) < 0.01; },   // (while the thumb is held the number runs ahead of the app)
      do: async () => { const r = await load(); type(mo(), 'nb-a', r ? r.a : A_GOAL / S().scale); } },

    { id: 'grow', ws: 'model', text: 'Watch the lattice grow until it covers the snowman.',
      enter: () => { G.opened = false; run = { at: -1, k: 0, n: 0 }; const s = S(); if (!covers() && s.solver && s.solver.steps >= s.target) s.api.run(10000); },
      beat: () => { if (!G.opened && settled() && !covers() && S().solver.steps < 9000) S().api.run(10000); },         // stopped on the way (step, the steps slider)
      done: () => rests() || (settled() && (covers() || S().solver.steps >= 9000)),
      said: () => (covers() ? `The lattice covers the snowman: ${sites()} sites.` : `The lattice has ${sites()} sites.`),
      skip: { title: 'opens this lattice as it is when it has grown, with a = 2.89 cm', can: () => !!ready,
        run: async () => { const r = await load(); G.opened = true; return r && (await openReady(mo(), r, until)) && (await until(covers, 3000)) ? '' : 'next'; } },
      after: stopGrowing },

    { id: 'to-simulate', ws: 'model', to: 'simulate', text: 'Open Simulate. It shows the lattice woven.', limit: 30000,
      enter: async () => { stopGrowing(); if (si()?.ready) { si().WS.app.stopRun(); await firstScene(); } else G.fresh = true; },
      rings: () => [{ el: document.querySelector('#wv-ws [data-ws="simulate"]') }],
      beat: () => takeOver('simulate'), done: () => has('simulate') && !!st(), do: () => api.switchTo('simulate') },

    { id: 'lean', ws: 'simulate', text: 'Press run and wait.', said: () => (movedCm() >= LEAN * 0.8 ? 'It leans over: nothing holds the base.' : 'Nothing holds the base.'),
      enter: setUp, rings: () => (running() ? [] : [{ el: si().root.querySelector('.wv-pill [data-rb="0"]'), round: true }]),
      done: () => it() > 0 && (movedCm() >= LEAN || ended()), do: () => { if (!running()) click('btn-run'); },
      skip: { title: 'stops the run and goes on', can: () => it() > 0, run: () => 'next' },
      after: () => si().WS.app.stopRun() },

    { id: 'reset', ws: 'simulate', text: () => (it() > 0 ? 'Press reset, the round arrow. Then open Anchors.' : 'Open Anchors.'),
      rings: () => [it() > 0 ? { el: si().root.querySelector('.wv-pill [data-rb="2"]'), round: true } : { el: document.querySelector('#wv-rail [data-g="anchors"]') }],
      done: () => it() === 0 && !running() && state.group.simulate === 'anchors' && si().panels.visible('setup'),
      do: async () => { if (it() > 0) click('btn-reset'); await wait(250); si().setGroup('anchors'); si().panels.open('setup'); } },

    { id: 'support', ws: 'simulate', group: 'anchors', sheet: false,
      text: () => missed() + (api.navMode() === 'classic' ? 'Hold, then drag a window over the base. Press Add support.' : 'Drag a window over the base. Press Add support.'),
      touch: () => missed() + 'Hold, then drag a window over the base. Press Add support.',
      enter: (how) => { if (it() > 0 && how === 'next') click('btn-reset'); }, after: () => { G.clean = it() === 0; },
      rings: () => {
        const m = si(), n = picked() >= HOLDS, act = m.root.querySelector('.wv-act:not([hidden]):not(.wv-pop) button');
        if (n && act) return [{ el: act }]; if (n && !m.panels.phone()) return [{ el: m.tools.querySelector('[data-t="0"]') }];
        return [{ rect: () => offset(baseRect()), dash: true, pad: 9 }];
      },
      done: () => atBase() >= HOLDS, said: 'The base is held.',
      do: async () => { si().WS.app.select(frames().filter((x) => x.h <= 0.12).map((x) => x.f)); await wait(500); click('btn-addanchor'); } },

    { id: 'stand', ws: 'simulate', text: () => (running() ? 'Wait until the laths have settled.' : 'Press run again.'), limit: 180000,
      enter: (how) => { if (how === 'next') { if (it() > 0 && !G.clean) click('btn-reset'); G.early = false; shapeStore.drop(); G.v0 = 0; } },   // (pressed already while the base was said to be held: that run counts)
      rings: () => (running() ? [] : [{ el: si().root.querySelector('.wv-pill [data-rb="0"]'), round: true }]),
      done: () => !running() && shared() && it() > 0 && (!!A().model.converged || G.early),
      beat: () => { if (((ended() && !A().model.converged && !shared()) || still()) && !G.sharing) { G.sharing = true; G.early = 'still'; shareNow().finally(() => { G.sharing = false; }); } },
      said: () => (G.early ? (G.early === 'still' ? 'It stands. The knots hardly move any more.' : 'It stands. The run was stopped early.') : 'It stands. The laths have settled into their relaxed shape.'),
      do: () => { if (!running()) click('btn-run'); },
      skip: { title: () => (sameAsReady() ? 'opens this run near its end' : it() < SETTLED ? 'after a few seconds: stops the run and goes on with the shape as it is then' : 'stops the run and goes on with the shape as it is now'),
        can: () => sameAsReady() || it() >= SETTLED,
        run: async () => {
          if (!sameAsReady()) { G.early = true; await shareNow(); return ''; }
          await openRun(); const at = it(); await until(() => !running() || it() > at + 6000, 20000);
          if (!A().model.converged) { G.early = true; await shareNow(); } else await until(shared, 3000); return '';
        } } },

    { id: 'to-assemble', ws: 'simulate', to: 'assemble', text: 'Open Assemble.', limit: 30000,
      rings: () => [{ el: document.querySelector('#wv-ws [data-ws="assemble"]') }],
      beat: () => { const m = as(); if (inFront('assemble') && W().S.pattern !== 'hex') m.root.querySelector('#pat-grid [data-pat="hex"]')?.click(); takeOver('assemble'); },
      done: () => has('assemble') && !!plan(), do: () => api.switchTo('assemble') },

    { id: 'relaxed', ws: 'assemble', text: 'Press Show relaxed shape.',
      enter: async (how) => {
        calm(); if (how === 'back') { shape().setOn(false); if (shapeStore.record) delete shapeStore.held.assemble; }
        await until(() => as().root.querySelector('.wv-banner.wv-shape:not([hidden])') || shape().state.on, 4000);
        if (!shapeStore.record) return 'skip';
      },
      rings: () => [{ el: as().root.querySelector('.wv-banner.wv-shape:not([hidden]) [data-sa="show"]') }],
      done: () => shape().state.on || (!!shapeStore.record && shapeStore.held.assemble === shapeStore.record.version),
      do: () => { shape().show(shapeStore.record); } },

    { id: 'lath', ws: 'assemble', group: 'disc', text: 'Type the length of your laths, then press Enter.', touch: 'Type the length of your laths, then tap Done.',
      enter: () => {
        calm(); G.typed = 0; const f = field(); G.was = f?.value;
        if (f && !f.dataset.guide) { f.dataset.guide = '1'; const yes = () => { G.typed = performance.now(); }; f.addEventListener('change', yes); f.addEventListener('keydown', (e) => { if (e.key === 'Enter') yes(); }); f.addEventListener('blur', yes); }   // the length may be the right one already, and a phone's number pad has no Enter
      },
      rings: () => [{ el: field()?.closest('.row'), pad: 6 }],
      done: () => G.typed > 0 && performance.now() - G.typed > 900 && !!plan() && !!stats(),
      said: () => { const t = stats(); return t ? `${t.laths} laths of ${+(+lathNow()).toPrecision(4)} cm for the snowman.` : ''; },
      do: () => { const f = field(); if (!G.typed) type(as(), f, f && f.value !== G.was && +f.value > 0 ? f.value : LATH); G.typed = performance.now(); } },                 // a length that was typed stays

    { id: 'cell', ws: 'assemble', text: 'Press next step until the first cell closes. Direction shows under or over.', said: 'The first cell is closed.', limit: 12000,
      enter: async () => { calm(); await until(() => !!plan() && firstClosed() >= 0, 15000); H().go(0); },
      rings: () => [{ el: as().$('h-next'), round: true }, { rect: () => offset(directions()), pad: 5 }],
      done: () => H().k >= firstClosed() && firstClosed() >= 0,
      do: async () => { const n = guide.task; while (guide.task === n && H().k < firstClosed()) { as().$('h-next').click(); await wait(450); } } },

    { id: 'woven', ws: 'assemble', text: 'Press last step, the arrow on the far right.', enter: () => calm(),
      rings: () => [{ el: as().$('h-last'), round: true }],
      done: () => !!plan() && H().k >= H().n - 1, said: 'The snowman is woven.',
      do: () => as().$('h-last').click() },
  ];

  // ================================================================================================ the five tips: each once, when its thing happens
  const handed = (p, k) => { let n = 0; for (let i = 0; i <= k; i++) n += (p.steps[i].newPieces || []).length; return n; };
  /** the place of a knot (a lattice edge) in Assemble's view */
  const knotAt = (e) => { const w = W().view.w, f = lens('assemble'); return f && w && w.edgeMid ? f(w.edgeMid[3 * e], w.edgeMid[3 * e + 1], w.edgeMid[3 * e + 2]) : null; };
  /** the ends that hang from the laths handed out before the one in hand; one of them that is in the view, the same while it stays there */
  const greyEnds = () => { const v = W().view, out = []; for (let k = v.step - 1; k >= 0; k--) out.push(...remaining(Object.create(v, { step: { value: k } }))); return out; };
  let grey = -1;
  function greyAt() {
    const f = lens('assemble'), P = f ? greyEnds().map((r) => f(...r.p)) : [], b = W().view.canvas.getBoundingClientRect(), bar = as().$('history')?.getBoundingClientRect();
    const inside = (q) => q && q.x > b.left + 40 && q.x < b.right - 40 && q.y > b.top + 60 && q.y < Math.min(b.bottom, bar ? bar.top : b.bottom) - 20;
    if (!inside(P[grey])) grey = P.findIndex(inside); return P[grey] || null;
  }
  let five = null, kTip = -1;
  const tips = [
    { id: 'five-seven', ws: 'model', html: '<p>At a <b>5</b>, five triangles meet: the shape closes like a ball.</p><p>At a <b>7</b>, seven meet: it opens like a saddle.</p>',
      when: () => { const s = S(), l = s?.lat; if (!l || !l.valence || s.frozen || (guide.on ? !(guide.task >= 2 || (guide.task === 1 && guide.phase === 'ok')) || !covers() : s.solver.steps < 500 || !(rests() || settled()))) return null; five = null; return at5() ? at5 : null; },
      stays: () => !!S()?.lat && !S().frozen },
    { id: 'supports', ws: 'simulate', html: 'Simulate shows how the material responds. A support, added in Anchors, holds it in place.',
      when: () => (it() > 0 && !running() && !held() ? () => { const r = baseRect(); return r && { x: r.r - (r.r - r.l) * 0.12, y: (r.t + r.b) / 2 }; } : null),
      stays: () => !held() && !running() && !A().selection.length && !(guide.on && guide.task > 4) },   // (it would lie where the window is drawn)
    { id: 'grey-ends', ws: 'assemble', html: 'The grey ends are not woven yet.',
      when: () => { const p = plan(), h = H(); if (!p || !h || h.k < 1 || h.k >= firstClosed() || handed(p, h.k) < 2 || h.playing || !greyEnds().length) return null; kTip = h.k; grey = -1; return greyAt; },
      stays: () => H()?.k === kTip },
    { id: 'clips', ws: 'assemble', html: 'Hold these knots with clips until the cell closes.',
      when: () => { const p = plan(), h = H(); if (!p || !h || h.k >= firstClosed() || h.playing) return null; const made = p.steps.slice(0, h.k + 1).flatMap((s) => s.knotIds || []); if (made.length < 3) return null; const e = made[made.length - 1]; return () => knotAt(e); },
      stays: () => H()?.k < firstClosed() },
    { id: 'joint', ws: 'assemble', html: () => `${G.starts ? 'A new lath starts here. It overlaps the old one' : 'Two laths join here. They overlap'} over ${G.over} knot${G.over === 1 ? '' : 's'}.`,
      when: () => {
        const p = plan(), h = H(), s = p && h && !h.playing ? p.steps[h.k] : null; if (!s) return null;
        const j = (s.knots || []).filter((q) => q.join); if (!j.length) return null; G.over = j.length; G.starts = !!(s.newPieces || []).length; kTip = h.k; const e = j[j.length >> 1].e; return () => knotAt(e);
      },
      stays: () => H()?.k === kTip },
  ];
  /** a 5 on the side of the user, the one furthest to the right; the same one while the lattice stays */
  function at5() {
    const l = S().lat, f = lens('model'); if (!f || !l.valence) return null;
    if (!five || five.lat !== l) {
      const all = []; let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < l.valence.length; i++) { const q = f(l.P[3 * i], l.P[3 * i + 1], l.P[3 * i + 2]); if (!q) continue; lo = Math.min(lo, q.d); hi = Math.max(hi, q.d); if (l.valence[i] === 5 && (!l.interior || l.interior[i])) all.push({ i, q }); }
      if (!all.length) return null; const far = (x) => (x.q.d - lo) / (hi - lo || 1), near = all.filter((x) => far(x) < 0.4).sort((a, b) => b.q.x - a.q.x);
      five = { lat: l, i: (near[0] || all.sort((a, b) => a.q.d - b.q.d)[0]).i };
    }
    const i = five.i; return f(l.P[3 * i], l.P[3 * i + 1], l.P[3 * i + 2]);
  }

  // ================================================================================================ the cards
  /** a surface of the user's own: Model comes to the front with the file dialog */
  const own = () => { const m = mo(); if (m?.ready) m.$('file-stl')?.click(); api.switchTo('model').then(() => { if (!m) mo()?.panels.open('option'); }); };
  landing().then((L) => { G.landing = L?.model?.surface || null; });
  const cards = {
    start: ({ menu } = {}) => ({ title: 'Weave a snowman',
      text: ['This app turns a surface into a weave that you can make by hand. Try it with a snowman, 30 cm tall, in 12 tasks.', ...(menu ? ['The snowman takes the place of what is open now. Export first what you want to keep.'] : [])],
      buttons: [{ label: 'Start', run: 'start' }, { label: 'Open my own surface…', run: own }, { label: menu ? 'Close' : 'Look around' }] }),
    end: () => { const t = stats(); return { title: 'The snowman is woven',
      text: t ? [`${t.pieces} pieces from ${t.laths} laths of ${+(+lathNow()).toPrecision(4)} cm.`] : [],
      buttons: [{ label: 'Weave it by hand', run: () => H()?.go(0) }, { label: 'Open my own surface…', run: own }, { label: 'How it works', run: () => window.open(api.DEFS.assemble.docs[0].href, '_blank', 'noopener') }] }; },
  };

  return {
    tasks, tips, cards,
    begin: () => { Object.assign(G, { fresh: false, typed: 0, opened: false, early: false, sharing: false, low: null, same: null }); },
    end: calmOff,
    /** the start card is for the app as it opens: gone once another surface is there */
    touched: () => { const s = S(); return !!(s && s.carrier && G.landing && s.carrier.name !== G.landing); },
    /** the tutorial goes on as long as the snowman is what the workspaces show */
    valid: (i) => (i <= 2 ? !mo()?.ready || S().carrier?.name === SURFACE : store.lattice?.name === SURFACE),
    /** where the model is on the screen, so that a tip can stand beside it */
    shape: (id) => frameOf(id, points(id)),
    test: { G, load, st, movedCm, it, atBase, frames, sameAsReady, openRun, covers, rests, sites, stats, plan, firstClosed, lens },
  };
}
