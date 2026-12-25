// Woven, checked: node tools/test_woven.cjs [address] [part]
// The part `order` needs no browser: a weaver who goes their own way through the plans of eight lattices, with the planner
// alone (about a minute). The parts app, ask and back drive Assemble in a headless browser (python3 serve.py first; the
// address defaults to http://localhost:8090/weave/), about half a minute each. It counts what is not as it should be (exit
// code 1 when anything is) and clears what the app keeps in the browser for that address.
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
const BASE = process.argv[2] && /^https?:/.test(process.argv[2]) ? process.argv[2] : 'http://localhost:8090/weave/';
const ONLY = process.argv.slice(2).filter((a) => !/^https?:/.test(a)), ROOT = path.resolve(__dirname, '..');
let failed = 0, count = 0;
const ok = (cond, what, got = '') => { count++; if (cond) console.log('  ok   ' + what); else { failed++; console.log('  FAIL ' + what + (got !== '' ? '\n       got: ' + String(typeof got === 'string' ? got : JSON.stringify(got)).slice(0, 700) : '')); } };

// ---------------------------------------------------------------- order: the planner and the edits, no page
/** the module's own code without what needs a page (its first import is the shared store, for a browser) */
async function modules() {
  const js = (f) => import(pathToFileURL(path.join(ROOT, 'assemble/js', f)).href);
  return { W: await js('weave.js'), P: await js('planner.js'), A: await js('algorithms.js'), T: await js('patterns.js'), O: await import(pathToFileURL(path.join(ROOT, 'workspaces/assemble-woven.js')).href) };
}
const words = (st) => `${st.cell}|${st.piece ? st.piece.label : ''}|${st.cont ? 'on' : 'new'}|${st.dir}|${(st.knots || []).map((q) => q.e + (q.join ? 'j' : '') + (q.goesOver ? 'o' : 'u')).join()}`;
const laths = (p) => p.pieceList.map((pc) => `${pc.label}:${pc.strand}:${pc.q0}-${pc.q1}`).join(' ');
const random = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
async function order() {
  const { W, P, A, T, O } = await modules();
  for (const [file, lath, k, pattern, K] of [['v4Cone_sharp_v4_103v', 14, 2, 'hex', 1], ['sphere_v3_122v', 12, 3, 'hex', 1], ['sphere_v3_122v', 9, 4, 'hex', 1], ['cylinder_v6_104v', 8, 5, 'hex', 1], ['snowmen_v3_163v_frozen', 14, 2, 'hex', 1], ['genus1_torus_v6_201v', 14, 2, 'hex', 1], ['y_shape_round_v9_75v', 10, 1, 'hex', 1], ['cylinder_v6_104v', 14, 2, 'hex', 3], ['tube_v6_84v', 12, 2, 'mad', 1]]) {
    const d = W.parseOBJ(fs.readFileSync(path.join(ROOT, 'examples/lattices', file + '.obj'), 'utf8')), V = Float64Array.from(d.V), F = Int32Array.from(d.F);
    W.orientConsistent(F); W.orientOutward(V, F); const w = T.patternWeave(V, F, { id: pattern }); w.side = 1;
    const a = d.meta.a || W.medianEdge(w), base = { K, Lmax: lath * a, k, hold: 4, picks: null, flip: new Set(), lath: { width: 0.2 * a, thickness: 0.05 * a } };
    const weights = { jumps: 0.7, moves: 0.5, joints: 0.5, clear: 0.5, ends: 0.5, figure: 0.5, held: 0.5 };
    const plan = (R) => A.runPlan(w, 'spiral', R ? { ...base, kept: O.keptOf(R) } : base, {}, weights, true).plan, all = (p) => p.steps.map(words).join('\n');
    const once = (p) => { const n = new Map(); for (const s of p.steps) for (const q of s.knots || []) if (!q.join) n.set(q.e, (n.get(q.e) || 0) + 1); return `${n.size} ${[...n.values()].filter((x) => x > 1).length}`; };
    const p0 = plan(null), rnd = random(7 * w.nV + K), bad = { past: 0, laths: 0, once: 0, next: 0, undo: 0 }; let presses = 0, half = 0;
    let R = JSON.parse(JSON.stringify({ base: O.keepPlan(w, p0), edits: [], done: {} })), p = p0, step = 2 + Math.floor(rnd() * 12);
    const same = all(plan(R)) === all(p0);
    for (let g = 0; g < 14 && step < p.steps.length - 2; g++) {
      const open = [...Array(w.nV).keys()].filter((c) => O.canWeave(p, c, step)); if (!open.length) { step++; continue; }
      const c = open[Math.floor(rnd() * open.length)], Q = O.withCell(R, p, c, step), q = plan(Q); presses++; if (step < p.steps[step].last) half++;
      if (p.steps.slice(0, step + 1).some((s, i) => words(s) !== words(q.steps[i]))) bad.past++;
      if (laths(q) !== laths(p0)) bad.laths++; if (once(q) !== once(p0)) bad.once++; if (q.steps[step + 1].cell !== c || !q.steps[step + 1].placed) bad.next++;
      if (Q.edits.length > R.edits.length && all(plan(O.without(Q, Q.edits[Q.edits.length - 1]))) !== all(p)) bad.undo++;
      R = Q; p = q; step += 1 + Math.floor(rnd() * p.steps.length / 9); if (rnd() < 0.15) step = Math.max(2, step - 15);
    }
    ok(same && presses > 3 && !Object.values(bad).some(Boolean), `${file}, ${pattern}, overlap ${k}, ${K} weaver${K > 1 ? 's' : ''}: ${presses} cells woven early (${half} in the middle of a cell), nothing woven before them changes, no lath is cut anew, undo gives the plan back`, { same, presses, ...bad });
  }
}

// ---------------------------------------------------------------- the app
async function session(clean = true, from = null) {
  const { chromium } = require('playwright');
  const b = from ? from.b : await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const p = from ? from.p : await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage(), errs = from ? from.errs : [];
  if (!from) { p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); }); }
  await p.goto(BASE + '#assemble'); if (clean) await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForFunction(() => { const m = window.weave && window.weave.M && window.weave.M.assemble; return m && m.WS.app && m.WS.app.S.plan && !m.busy; }, null, { timeout: 40000 }); await p.waitForTimeout(1200);
  const run = (fn, arg) => p.evaluate(([fn, arg]) => { const m = window.weave.M.assemble, app = m.WS.app; return (new Function('m', 'app', 'S', 'root', 'arg', 'return (' + fn + ')(m, app, app.S, m.root, arg)'))(m, app, app.S, m.root, arg); }, [fn.toString(), arg]);
  const s = { b, p, errs, run, wait: (t = 700) => p.waitForTimeout(t) };
  s.plan = () => run((m, app, S) => S.plan.steps.map((x) => x.cell + (x.piece ? x.piece.label : '') + x.dir + (x.knots || []).map((q) => q.e + (q.goesOver ? 'o' : 'u')).join()).join('|'));
  s.state = () => run((m, app, S, root) => ({ step: S.step, steps: S.plan.steps.length, state: m.order.state, cells: m.order.record ? m.order.record.edits.map((e) => e.cell) : [], placed: S.plan.steps.filter((x) => x.placed).map((x) => x.cell), chips: root.querySelectorAll('#h-icons .hs.placed').length, notice: (root.querySelector('.wv-order:not([hidden]) .t') || {}).textContent || '' }));
  s.go = (k) => run((m, app, S, root, k) => { app.history.go(k); }, k);
  /** the open cell furthest down the plan that can be woven now (nth: which of them), woven */
  s.weave = () => run((m, app, S) => { const c = [...Array(S.w.nV).keys()].filter((c) => { const a = m.order.act(c); return a && a.label === 'Woven'; }).sort((x, y) => S.plan.stepOf[y] - S.plan.stepOf[x])[0]; m.order.act(c).run(); return c; });
  s.open = (name = 'cylinder_v6_104v') => run(async (m, app, S, root, name) => { await app.loadCase(app.MODELS.find((x) => x.file.includes(name)).id); }, name);
  s.answer = async (t) => { await p.locator('.wv-order button', { hasText: t }).click(); await p.waitForTimeout(900); };
  s.set = (id, v) => run((m, app, S, root, [id, v]) => { const e = root.getElementById(id); e.value = v; e.dispatchEvent(new Event('change')); }, [id, v]);
  return s;
}
async function app() {
  const s = await session(); await s.open(); await s.wait(1500); await s.run((m) => { m.setGroup('disc'); m.panels.close('setup'); });
  await s.go(40); await s.wait(500); const before = await s.plan(), n = (await s.state()).steps;
  // a real click on a cell that can be woven, and on it again
  const at = await s.run((m, app, S) => { const v = app.view, r = v.canvas.getBoundingClientRect(); for (let y = 0.2; y < 0.75; y += 0.02) for (let x = 0.2; x < 0.8; x += 0.015) { const X = r.left + x * r.width, Y = r.top + y * r.height, h = v.pick(X, Y); if (h && h.kind === 'cell') { const a = m.order.act(h.cell); if (a && a.label === 'Woven' && S.plan.stepOf[h.cell] > S.step + 5) return [X, Y, h.cell]; } } return null; });
  ok(!!at, 'a cell further on in the plan lies open in the view'); if (!at) { await s.b.close(); return; }
  const bar = () => s.p.locator('.wv-act button:visible'); await s.p.mouse.click(at[0], at[1]); await s.wait(300);
  ok((await bar().allTextContents()).map((t) => t.trim())[0] === 'Woven', 'a click on it offers Woven, first', await bar().allTextContents());
  await s.p.locator('.wv-act button', { hasText: 'Woven' }).first().click(); await s.wait();
  let st = await s.state(); ok(st.placed[0] === at[2] && st.step >= 41 && st.chips === st.placed.length, 'it is the next step, the History bar is on it, its chip is marked', st);
  ok(await s.run((m, app, S, root, [c, k]) => S.plan.steps[k].cell === c && S.plan.steps[S.step].closes, [at[2], 41]), 'the step on screen is the last of the cell');
  ok((await s.run((m, app, S, root, c) => { const a = m.order.act(c); return a && a.label; }, at[2])) === 'Undo woven', 'the same cell offers Undo woven');
  await s.run((m, app, S, root, c) => m.order.act(c).run(), at[2]); await s.wait(); st = await s.state();
  ok(st.state === 'none' && st.steps === n && st.step === 40 && before === await s.plan(), 'Undo woven gives the plan as it was, one step back', st);
  // the joints stay the ones Simulate has
  const joints = () => s.p.evaluate(async () => { const { discStore } = await import(new URL('shared/disc-store.js', location.href).href); return discStore.record && discStore.record.version; });
  const v0 = await joints(); await s.go(30); await s.weave(); await s.go(55); await s.weave(); await s.wait(900); ok(v0 === await joints(), 'the shared joints are the same ones: Simulate has nothing to update');
  const out = await s.run((m, app, S, root) => { app.exportPlan(); const j = JSON.parse(root.querySelector('textarea').value); root.getElementById('modal').hidden = true; return j.steps.filter((x) => x.placed).length; }); ok(out === (await s.state()).placed.length && out >= 2, 'the exported plan marks the steps placed by hand', out);
  await s.set('sel-method', await s.run((m, app, S, root) => [...root.getElementById('sel-method').options].map((o) => o.value).find((v) => v !== 'spiral'))); await s.wait(900); await s.answer('New plan'); await s.go(20);
  const offered = () => s.run((m, app, S) => [...Array(S.w.nV).keys()].filter((c) => m.order.act(c)).length); ok(await offered() === 0, 'Ring to ring: not offered');
  ok(!s.errs.length, 'no errors on the page', s.errs); await s.b.close();
}
async function ask() {
  const s = await session(); await s.open(); await s.wait(1500); await s.go(30); await s.weave(); await s.go(50); await s.weave(); await s.wait(900); const mine = await s.plan(), step = (await s.state()).step;
  for (const [what, change, says] of [['another lath length', () => s.run((m, app, S) => { S.lengthCm *= 0.8; app.replan(); }), 'lath'], ['another start', () => s.run((m, app, S) => app.pickCell((S.plan.start + 50) % S.w.nV, false)), 'start'], ['two weavers', () => s.set('nb-weavers', 2), '1 weaver'], ['Ring to ring', () => s.run((m, app, S, root) => { const e = root.getElementById('sel-method'); e.value = [...e.options].map((o) => o.value).find((v) => v !== 'spiral'); e.dispatchEvent(new Event('change')); }), 'cell tour']]) {
    await change(); await s.wait(1000); const st = await s.state(); ok(st.state === 'ask' && st.notice.includes('2 cells') && st.notice.includes(says) && !st.placed.length, `${what}: asked before the order goes`, st);
    await s.answer('Keep my order'); const k = await s.state(); ok(k.state === 'kept' && k.step === step && mine === await s.plan() && !k.notice, 'Keep my order: its settings, its laths and the step are back', k);
  }
  await s.run((m, app, S, root) => { const e = root.getElementById('nb-hold'); e.value = 3; e.dispatchEvent(new Event('change')); }); await s.wait(600); ok((await s.state()).state === 'kept', 'a setting that changes no lath and no step asks nothing');
  await s.run((m, app, S) => app.pickCell((S.plan.start + 50) % S.w.nV, false)); await s.wait(900); await s.answer('New plan'); const st = await s.state();
  ok(st.state === 'none' && !st.cells.length && !st.notice && (await s.run((m) => m.WS.storage.getItem('sp.woven'))) === '[]', 'New plan: the order is dropped', st);
  ok(!s.errs.length, 'no errors on the page', s.errs); await s.b.close();
}
async function back() {
  const s = await session(); await s.open(); await s.wait(1500); await s.run((m, app, S) => app.pickCell(60, false)); await s.wait(600); await s.go(30); await s.weave(); await s.go(50); await s.weave(); await s.wait(1200); const mine = await s.plan();
  await session(false, s); ok((await s.state()).state === 'none', 'after a reload the app opens on its first lattice, without the order');
  await s.open(); await s.wait(2000); let st = await s.state(); ok(st.state === 'kept' && mine === await s.plan() && (await s.run((m, app, S) => S.rule === 'pick' && S.picks[0] === 60)), 'the lattice opened again has its order and its start', st);
  await s.open('sphere_v3_122v'); await s.wait(1500); ok((await s.state()).state === 'none', 'another lattice does not');
  await s.run((m, app, S, root) => root.getElementById('btn-defaults').click()); await s.wait(2500); ok((await s.run((m) => m.WS.storage.getItem('sp.woven'))) === null, '"reset all settings" forgets the orders');
  ok(!s.errs.length, 'no errors on the page', s.errs); await s.b.close();
}
(async () => {
  for (const [name, fn, what] of [['order', order, 'a weaver who goes their own way'], ['app', app, 'Woven and Undo woven in Assemble'], ['ask', ask, 'other settings'], ['back', back, 'the order comes back with its lattice']]) { if (ONLY.length && !ONLY.includes(name)) continue; console.log(`${name}: ${what}`); await fn(); }
  console.log(failed ? `\n${failed} of ${count} checks failed` : `\nall ${count} checks passed`); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
