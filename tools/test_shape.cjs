// The relaxed shape, from Simulate to Assemble, checked in the running app: node weave/tools/test_shape.cjs [address] [part]
// (python3 weave/serve.py first; the address defaults to http://localhost:8090/weave/). It drives both workspaces through
// a headless browser and counts what is not as it should be (exit code 1 when anything is). It clears what the app keeps
// in the browser for that address. About ten minutes, most of it the solver (49 checks); every part starts from a clean page, so
// one can be run alone. The parts: simulate (Simulate first, CPU solver: sharing, the notice, the switch, the plan
// untouched, patterns, a newer shape, another lattice), turned (Assemble first, a lattice whose top was turned),
// gpu (the same sharing with the WebGPU solver, on the software adapter of the test browser).
const { chromium } = require('playwright');
// (the app opens on the landing preset since 10 Dec, the sharp v4 cone; these checks are written for the v5 dome, so the
// address asks for that scene unless it names one itself)
const ADDR = process.argv[2] && /^https?:/.test(process.argv[2]) ? process.argv[2] : 'http://localhost:8090/weave/';
const BASE = /[?&]scene=/.test(ADDR) ? ADDR : ADDR + (ADDR.includes('?') ? '&' : '?') + 'scene=examples/scenes/v5dome_cm.json';
const ONLY = process.argv.slice(2).filter((a) => !/^https?:/.test(a));
const GL = ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'], GPU = ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-webgpu-adapter=swiftshader'];
let failed = 0;
const ok = (cond, what, got = '') => { if (cond) console.log('  ok   ' + what); else { failed++; console.log('  FAIL ' + what + (got !== '' ? '\n       got: ' + String(typeof got === 'string' ? got : JSON.stringify(got)).slice(0, 600) : '')); } };

async function session(args) {
  const b = await chromium.launch({ args });
  const p = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
  const inWs = (ws, fn, arg) => p.evaluate(([ws, fn, arg]) => { const root = document.querySelector(`.wv-host[data-ws="${ws}"]`).shadowRoot; return (new Function('root', 'arg', 'return (' + fn + ')(root, arg)'))(root, arg); }, [ws, fn.toString(), arg]);
  const sim = (fn, arg) => p.evaluate(([fn, arg]) => { const app = globalThis.__weave.ws.simulate.app; return (new Function('app', 'A', 'arg', 'return (' + fn + ')(app, app.A, arg)'))(app, app.A, arg); }, [fn.toString(), arg]);
  const asm = (fn, arg) => p.evaluate(([fn, arg]) => { const app = globalThis.__weave.ws.assemble.app; return (new Function('app', 'S', 'arg', 'return (' + fn + ')(app, app.S, arg)'))(app, app.S, arg); }, [fn.toString(), arg]);
  const go = async (ws, ms) => { await p.evaluate((ws) => { [...document.querySelectorAll('button[data-ws]')].find((x) => x.dataset.ws === ws).click(); }, ws); await p.waitForTimeout(ms); };
  const fresh = async (hash) => { await p.goto(BASE + hash); await p.waitForTimeout(3000); await p.evaluate(() => localStorage.clear()); await p.goto('about:blank'); await p.goto(BASE + hash); await p.waitForTimeout(8000); };
  const change = async (ws, sel, v, ms = 1500) => { await inWs(ws, (root, [sel, v]) => { const e = root.querySelector(sel); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, v]); await p.waitForTimeout(ms); };
  const click = async (ws, sel, ms = 900) => { const r = await inWs(ws, (root, sel) => { const e = root.querySelector(sel); if (!e) return false; e.click(); return true; }, sel); await p.waitForTimeout(ms); return r; };
  /** the shared shape, as numbers that travel */
  const shape = () => p.evaluate(async (base) => {
    const s = (await import(new URL('shared/shape-store.js', base).href)).shapeStore, r = s.record; if (!r) return null;
    let fin = true; for (const a of [r.K0, r.K, r.N]) for (const v of a) if (!Number.isFinite(v)) fin = false;
    let nrm = 0; for (let i = 0; i < r.n; i++) if (Math.abs(Math.hypot(r.N[3 * i], r.N[3 * i + 1], r.N[3 * i + 2]) - 1) < 1e-9) nrm++;
    return { version: r.version, source: r.source, lattice: r.lattice, n: r.n, sizes: [r.K0.length, r.K.length, r.N.length], info: r.info, held: { ...s.held }, finite: fin, normals: nrm };
  }, BASE);
  const stores = () => p.evaluate(async (base) => { const d = (await import(new URL('shared/disc-store.js', base).href)).discStore, l = (await import(new URL('shared/store.js', base).href)).store; return { disc: d.record ? d.record.version : 0, lattice: l.lattice ? l.lattice.version : 0, held: { ...l.held } }; }, BASE);
  /** the line in Simulate's Results */
  const row = () => inWs('simulate', (root) => { const r = root.querySelector('#sec-results .wv-shape-row'); return r ? { text: r.querySelector('[data-k="txt"]').textContent, off: r.querySelector('button').disabled } : null; });
  /** Assemble: what the view shows, what the app holds, the switch, the notice */
  const view = () => asm((app, S) => {
    const v = app.view, w = S.w, m = window.weave.M.assemble, root = m.root, sw = root.querySelector('.wv-shape-row .wv-sw'), bn = root.querySelector('.wv-banner.wv-shape');
    let d = 0; for (let e = 0; e < w.nE; e++) d = Math.max(d, Math.hypot(v.w.edgeMid[3 * e] - w.edgeMid[3 * e], v.w.edgeMid[3 * e + 1] - w.edgeMid[3 * e + 1], v.w.edgeMid[3 * e + 2] - w.edgeMid[3 * e + 2]));
    let own = 0; for (let e = 0; e < w.nE; e++) { const [a, b] = w.edges[e]; for (let c = 0; c < 3; c++) own = Math.max(own, Math.abs(w.edgeMid[3 * e + c] - 0.5 * (w.V[3 * a + c] + w.V[3 * b + c]))); }
    let site = 0; for (let i = 0; i < w.nV; i++) site = Math.max(site, Math.hypot(v.w.V[3 * i] - w.V[3 * i], v.w.V[3 * i + 1] - w.V[3 * i + 1], v.w.V[3 * i + 2] - w.V[3 * i + 2]));
    let side = 1; for (let e = 0; e < w.nE; e++) side = Math.min(side, v.w.edgeNrm[3 * e] * w.edgeNrm[3 * e] + v.w.edgeNrm[3 * e + 1] * w.edgeNrm[3 * e + 1] + v.w.edgeNrm[3 * e + 2] * w.edgeNrm[3 * e + 2]);
    const P = v.lathGeo.attributes.position.array; let h = 0; for (let i = 0; i < P.length; i++) h = (h * 31 + Math.round(P[i] * 1e4)) % 2147483647;
    return { relaxed: v.w.relaxed || 0, standIn: v.w !== w, moved: d, site, side, designKept: own < 1e-9, laths: h, on: m.shape.state.on, shown: m.shape.state.shown ? m.shape.state.shown.version : 0,
      sw: sw.getAttribute('aria-checked') === 'true', swOff: sw.getAttribute('aria-disabled') === 'true', hint: root.querySelector('.wv-shape-row [data-k="hint"]').textContent, hintShown: !root.querySelector('.wv-shape-row [data-k="hint"]').hidden, tip: root.querySelector('.wv-shape-row .info').dataset.tipText,
      notice: bn.hidden ? '' : bn.innerText.replace(/\s*\n+\s*/g, ' | '), step: S.step, steps: S.plan.steps.length - 1, pieces: S.plan.pieceList.length, pattern: S.pattern, cells: w.nV, knots: w.nE, up: S.up, scale: S.scale, sel: v.selPiece, samePlan: S.plan === window.__plan0 };
  });
  const keepPlan = () => asm((app, S) => { window.__plan0 = S.plan; return JSON.stringify([S.plan.order, S.plan.pieceList.length, S.plan.steps.length]); });
  /** run the solver until it stops; the tolerance is loosened so that it does not take minutes */
  const relax = async (tol = '0.01', limit = 300000) => {
    if (tol) await change('simulate', '#nb-tol', tol, 400);
    const t0 = Date.now(); await sim((app) => app.startRun());
    for (;;) { await p.waitForTimeout(1500); const s = await sim((app, A) => ({ run: !!A.running, it: A.model.st.iteration, conv: !!A.model.converged })); if (!s.run) { await p.waitForTimeout(1200); return { ...s, s: Math.round((Date.now() - t0) / 1000) }; } if (Date.now() - t0 > limit) { await sim((app) => app.stopRun()); await p.waitForTimeout(1500); return { ...s, s: -1 }; } }
  };
  /** a number of iterations, and wait for them (the solver stops earlier when it has converged) */
  const step = async (n) => {
    await change('simulate', '#nb-step', String(n), 200); const it0 = await sim((app, A) => A.model.st.iteration); await click('simulate', '#btn-step', 500);
    for (let k = 0, last = -1; k < 240; k++) { const s = await sim((app, A) => ({ it: A.model.st.iteration, busy: !!A.busy })); if (!s.busy && s.it > it0 && (s.it >= it0 + n || s.it === last)) break; last = s.it; await p.waitForTimeout(500); }
    await p.waitForTimeout(600);
  };
  return { b, p, errs, inWs, sim, asm, go, fresh, change, click, shape, stores, row, view, keepPlan, relax, step };
}
const near = (a, b, rel = 1e-9) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));

const PARTS = {
  async simulate() {
    const T = await session(GL), { p, sim, asm, go, fresh, change, click, shape, stores, row, view, keepPlan, relax, step } = T; let r, s, v, t;
    console.log('Simulate: the shape is shared when a run has converged');
    await fresh('#simulate'); t = await row(); r = await shape();
    ok(await sim((app, A) => A.backend) === 'cpu', 'the CPU solver is in use');
    ok(t && /Not shared yet/.test(t.text) && t.off && r === null, 'nothing is shared before the solver has run, and the button is off', t);
    await step(150); t = await row(); r = await shape();
    ok(r === null && t && !t.off, 'after 150 iterations, not converged: still nothing shared, "Share the shape now" can be pressed', [r, t]);
    await click('simulate', '#sec-results .wv-shape-row button', 1200); r = await shape(); t = await row();
    ok(r && r.version === 1 && r.source === 'simulate' && !r.info.converged && r.info.iteration === 150 && r.info.max > 0 && /not converged/.test(t.text) && t.off, 'the button shares the shape as it is, marked not converged', [r && r.info, t]);
    ok(r && r.n === await sim((app, A) => A.topo.nKnots) && r.sizes.every((x) => x === 3 * r.n) && r.finite && r.normals === r.n, `a place and a normal for every knot (${r && r.n})`, r);
    const run = await relax(); r = await shape(); t = await row();
    ok(run.conv && r && r.version === 2 && r.info.converged && r.info.iteration === run.it, `the run converged (${run.it} iterations, ${run.s} s) and shared its shape by itself`, [run, r && r.info]);
    ok(r.info.max > 0 && r.info.median > 0 && r.info.median <= r.info.max && r.info.max < r.info.edge, `the knots moved: up to ${r.info.max.toFixed(2)} of a lattice edge of ${r.info.edge.toFixed(1)}`, r.info);
    ok(/^Shared with Assemble: iteration [\d,]+, converged\. The knots moved up to [\d.]+ cm\.$/.test(t.text) && t.off, 'Results says what Assemble has', t.text);
    ok(r.lattice === (await stores()).held.simulate, 'the shape is of the lattice Simulate shows');
    const again = await relax(''); s = await shape();
    ok(again.conv && s.version === 2, 'a second run that changes nothing shares no new shape', [again, s.version]);
    const max = r.info.max;

    console.log('Assemble: a notice, nothing changes by itself');
    await go('assemble', 9000); v = await view(); const plan0 = await keepPlan(), st0 = await stores();
    ok(v.cells === 51 && v.knots === r.n && v.pattern === 'hex', 'Assemble shows the same lattice, hexagonal weave', v);
    ok(!v.relaxed && !v.standIn && !v.on && !v.sw && !v.swOff, 'the view shows the designed shape, the switch is off and can be used', v);
    ok(/Simulate has relaxed this lattice: the knots moved up to [\d.]+ cm\. \| Show relaxed shape \| Keep designed shape/.test(v.notice), 'the notice offers Show relaxed shape and Keep designed shape', v.notice);
    ok(v.hint === '' && !v.hintShown && / From scene v5dome_cm, iteration [\d,]+, converged\.$/.test(v.tip), 'Display: no line under the switch while the shape is only on offer; the (i) says where it comes from', [v.hint, v.tip]);
    const lathsDesigned = v.laths;

    console.log('Show relaxed shape: the view moves, the plan does not');
    await click('assemble', '.wv-banner.wv-shape [data-sa="show"]', 1500); v = await view(); s = await stores();
    ok(v.relaxed === 2 && v.standIn && v.on && v.sw && !v.notice, 'the view shows the relaxed shape, the switch is on, the notice is gone', v);
    ok(near(v.moved, max * 1, 1e-9), `the knots of the view are Simulate's: they lie up to ${v.moved.toFixed(3)} from the design, as Simulate measured (${max.toFixed(3)})`, [v.moved, max]);
    ok(v.site > 0 && v.site <= max + 1e-9, `no site moved further than the knots (${v.site.toFixed(3)})`, v.site);
    ok(v.side > 0.5, `the normals at the knots point to the same side as before (the furthest turned ${(Math.acos(Math.min(1, v.side)) * 180 / Math.PI).toFixed(0)}°)`, v.side);
    ok(v.laths !== lathsDesigned, 'the strips are drawn anew');
    ok(v.designKept && v.samePlan && (await keepPlan()) === plan0, 'the app keeps the designed lattice and the same plan');
    ok(s.disc === st0.disc && s.lattice === st0.lattice, 'the shared lattice and the shared joints are not touched', [s, st0]);
    ok(/^knots moved up to [\d.]+ cm$/.test(v.hint) && v.hintShown && /^Draws the plan on the shape Simulate found for this lattice\. The plan, the joints, the lengths and the marks stay the designed ones\. Hexagonal weave only\. From scene v5dome_cm, iteration [\d,]+, converged\.$/.test(v.tip), 'Display: one result line under the switch; what the switch does is behind the (i)', [v.hint, v.tip]);
    const lathsRelaxed = v.laths;
    await click('assemble', '#h-last', 1200); await click('assemble', '#h-prev', 600); await click('assemble', '#h-prev', 900); v = await view();
    ok(v.relaxed === 2 && v.step === v.steps - 2, 'the History bar plays on the relaxed shape', [v.relaxed, v.step, v.steps]);

    console.log('The switch, a new plan, a selection');
    await asm((app) => app.selectPiece(3)); await p.waitForTimeout(400);
    await click('assemble', '.wv-shape-row .wv-sw', 1200); v = await view();
    ok(!v.relaxed && !v.standIn && !v.sw && !v.on && v.sel === 3 && v.samePlan, 'switch off: the designed shape, the same plan, the selected strip still selected', v);
    await click('assemble', '.wv-shape-row .wv-sw', 1200); v = await view();
    ok(v.relaxed === 2 && v.sw && v.sel === 3 && v.samePlan && !v.notice, 'switch on: the relaxed shape again, without a notice', v);
    await change('assemble', '#sec-disc .wv-disc [data-k="lath"]', '60', 2500); v = await view();
    ok(!v.samePlan && v.relaxed === 2 && v.designKept, 'another lath length: the plan is made again on the designed lattice and drawn on the relaxed shape', v);
    await change('assemble', '#sec-disc .wv-disc [data-k="lath"]', '100', 2500);

    console.log('Other patterns');
    await click('assemble', '.patcard[data-pat="star"]', 4000); v = await view();
    ok(v.pattern === 'star' && !v.relaxed && v.swOff && !v.sw && v.hint === 'hexagonal weave only' && v.hintShown && !v.notice, 'star weave: the designed shape, the switch cannot be used and says why', v);
    await click('assemble', '.patcard[data-pat="hex"]', 4000); v = await view();
    ok(v.pattern === 'hex' && v.relaxed === 2 && v.sw && !v.swOff, 'back to the hexagonal weave: the relaxed shape again', v);

    console.log('A newer shape: Update or Keep current');
    await go('simulate', 2500); await change('simulate', '#nb-tol', '0.000001', 400); await step(200); t = await row();   // a tighter tolerance: the solver goes on
    ok(/Shared with Assemble earlier/.test(t.text) && !t.off, 'the scene moved on: Results says the shape is the earlier one', t);
    await click('simulate', '#sec-results .wv-shape-row button', 1200); r = await shape();
    ok(r.version === 3 && !r.info.converged, 'shared again, as it is now', r.info);
    await go('assemble', 2500); v = await view();
    ok(v.relaxed === 2 && /The relaxed shape changed in Simulate: the knots now lie up to [\d.]+ cm from the design\. \| Update \| Keep current/.test(v.notice), 'Assemble keeps the shape it shows and asks: Update or Keep current', v);
    await click('assemble', '.wv-banner.wv-shape [data-sa="keep"]', 1200); v = await view();
    ok(v.relaxed === 2 && v.shown === 2 && !v.notice && / · newer shape in Simulate$/.test(v.hint), 'Keep current: the earlier shape stays, Display says there is a newer one', v);
    await click('assemble', '.wv-shape-row .wv-sw', 1000); await click('assemble', '.wv-shape-row .wv-sw', 1200); v = await view();
    ok(v.relaxed === 3 && near(v.moved, r.info.max) && /not converged/.test(v.hint), 'switch off and on: the newest shape, marked not converged', v);

    console.log('Another lattice: the shape is dropped');
    await change('assemble', '#sel-case', await T.inWs('assemble', (root) => [...root.querySelectorAll('#sel-case option')].map((o) => o.value).find((x) => /cylinder/i.test(x)) || root.querySelector('#sel-case option').value), 6000);
    v = await view(); r = await shape();
    ok(r === null && !v.relaxed && !v.on && v.swOff && v.hint === 'none yet: run Simulate' && !v.notice && v.cells !== 51, 'a lattice opened in Assemble: no shape any more, the designed shape, the switch off', [r, v]);
    await go('simulate', 3000); t = await row();
    ok(/^Not shared yet/.test(t.text), 'Simulate says nothing is shared', t);
    ok(T.errs.length === 0, 'no errors in the page', T.errs.slice(0, 4));
    await T.b.close();
  },

  async turned() {
    const T = await session(GL), { p, sim, go, fresh, change, click, shape, row, view, keepPlan, step } = T; let r, v;
    console.log('Assemble first, a lattice from a file, its top turned');
    await fresh('#assemble');
    await change('assemble', '#sel-case', await T.inWs('assemble', (root) => [...root.querySelectorAll('#sel-case option')].map((o) => o.value).find((x) => /cone/i.test(x)) || root.querySelector('#sel-case option').value), 6000);
    await change('assemble', '#sel-up', '+y', 4000); v = await view(); const plan0 = await keepPlan();
    ok(v.up === '+y' && v.swOff && v.hint === 'none yet: run Simulate', `Assemble shows ${v.cells} cells, turned so that the file's Y is up; no shape yet`, v);
    await go('simulate', 10000); await T.click('simulate', '.wv-banner [data-ba="asis"]', 6000);
    ok(await sim((app, A) => A.mesh.nV) === v.cells, 'Simulate took the lattice', await sim((app, A) => A.mesh.nV));
    await step(300); await click('simulate', '#sec-results .wv-shape-row button', 1200); r = await shape();
    ok(r && r.n === v.knots && r.finite && r.info.max > 0, `300 iterations, shared: ${r && r.n} knots, moved up to ${r && r.info.max.toFixed(3)} model units`, r && r.info);
    await go('assemble', 3000); v = await view();
    ok(/Simulate has relaxed this lattice/.test(v.notice) && !v.relaxed, 'Assemble finds its knots in the shape and asks', v);
    await click('assemble', '.wv-banner.wv-shape [data-sa="show"]', 1500); v = await view();
    ok(v.relaxed === r.version && near(v.moved, r.info.max, 1e-5), `shown in the turned frame: the knots lie up to ${v.moved.toFixed(4)} from the design, as Simulate measured (${r.info.max.toFixed(4)})`, [v.moved, r.info.max]);
    ok(v.site <= r.info.max + 1e-9 && v.side > 0.5 && v.designKept && v.samePlan && (await keepPlan()) === plan0, 'sites within the knots, normals on the same side, the plan untouched', v);
    await change('assemble', '#sel-up', '+z', 4000); v = await view();
    ok(v.up === '+z' && v.relaxed === r.version && near(v.moved, r.info.max, 1e-5), 'turned back: still the relaxed shape, in the new frame', v);
    ok(T.errs.length === 0, 'no errors in the page', T.errs.slice(0, 4));
    await T.b.close();
  },

  async gpu() {
    const T = await session([...GL, ...GPU]), { sim, go, fresh, click, shape, row, view, relax, step } = T; let r, v, t;
    console.log('The WebGPU solver (software adapter)');
    await fresh('#simulate');
    if (await sim((app, A) => A.backend) !== 'webgpu') { console.log('  --   this browser has no WebGPU: part skipped'); await T.b.close(); return; }
    await step(120); await click('simulate', '#sec-results .wv-shape-row button', 1500); r = await shape();
    const direct = await sim(async (app, A) => { await A.gpu.download(0); return A.model.st.iteration; });
    ok(r && r.version === 1 && r.finite && r.info.iteration === direct && r.info.max > 0, `"Share the shape now" fetches the state from the GPU first (iteration ${r && r.info.iteration}, knots moved up to ${r && r.info.max.toFixed(3)})`, [r && r.info, direct]);
    const run = await relax('0.01', 420000); r = await shape(); t = await row();
    ok(run.conv && r.version === 2 && r.info.converged && r.info.iteration === run.it && r.finite, `the run converged (${run.it} iterations, ${run.s} s) and shared its shape by itself`, [run, r.info]);
    ok(/^Shared with Assemble: iteration [\d,]+, converged/.test(t.text), 'Results says so', t.text);
    await go('assemble', 9000); await click('assemble', '.wv-banner.wv-shape [data-sa="show"]', 1500); v = await view();
    ok(v.relaxed === 2 && near(v.moved, r.info.max, 1e-9), 'Assemble shows it', [v.relaxed, v.moved, r.info.max]);
    ok(T.errs.length === 0, 'no errors in the page', T.errs.slice(0, 4));
    await T.b.close();
  },
};

(async () => {
  for (const name of ONLY.length ? ONLY : Object.keys(PARTS)) { if (!PARTS[name]) { console.log('no part ' + name); failed++; continue; } try { await PARTS[name](); } catch (e) { failed++; console.log('  FAIL part ' + name + ' stopped: ' + e.message.split('\n')[0]); } }
  console.log(failed ? `\n${failed} FAILED` : '\nall passed');
  process.exit(failed ? 1 : 0);
})();
